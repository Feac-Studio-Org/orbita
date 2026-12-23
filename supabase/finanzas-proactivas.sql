-- Finanzas más proactivas (ORB-51, 22 dic 2026): saldo, compras a cuotas con fecha de fin y recordatorios de pago de tarjeta.

-- Un gasto o ingreso que se repite puede terminar (la última cuota de una compra). Vacío: no termina.
alter table public.finance_entries add column if not exists ends_on date;

-- Saldo: con cuánta plata se arranca. Desde ahí se suman los ingresos y se restan los gastos y aportes.
create table if not exists public.finance_balances (
  space_id uuid not null references public.spaces(id) on delete cascade,
  currency text not null check (currency in ('COP', 'USD')),
  amount numeric not null,
  as_of date not null default (now() at time zone 'America/Bogota')::date,
  set_at timestamptz not null default now(),
  set_by uuid references auth.users(id) on delete set null,
  primary key (space_id, currency)
);

-- Tarjetas y los meses ya pagados. Marcar un pago no crea un gasto: las compras ya están anotadas.
create table if not exists public.finance_cards (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  pay_day int not null check (pay_day between 1 and 31),
  starts_on date not null default (now() at time zone 'America/Bogota')::date, -- los pagos anteriores no se cobran
  last_notice_on date, -- un solo aviso por día
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (id, space_id)
);
create index if not exists finance_cards_space on public.finance_cards(space_id);
create table if not exists public.finance_card_payments (
  card_id uuid not null,
  space_id uuid not null,
  month date not null check (extract(day from month) = 1), -- primer día del mes que se pagó
  paid_on date not null default (now() at time zone 'America/Bogota')::date,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (card_id, month),
  foreign key (card_id, space_id) references public.finance_cards(id, space_id) on delete cascade
);
create index if not exists finance_card_payments_space on public.finance_card_payments(space_id);

-- Mismas reglas que finance_entries: solo dueños y socios del espacio.
alter table public.finance_balances enable row level security;
alter table public.finance_cards enable row level security;
alter table public.finance_card_payments enable row level security;
create policy "ver saldo" on public.finance_balances for select to authenticated using (private.sees_all(space_id));
create policy "anotar saldo" on public.finance_balances for insert to authenticated with check (private.sees_all(space_id));
create policy "editar saldo" on public.finance_balances for update to authenticated using (private.sees_all(space_id)) with check (private.sees_all(space_id));
create policy "ver tarjetas" on public.finance_cards for select to authenticated using (private.sees_all(space_id));
create policy "crear tarjetas" on public.finance_cards for insert to authenticated with check (private.sees_all(space_id));
create policy "editar tarjetas" on public.finance_cards for update to authenticated using (private.sees_all(space_id)) with check (private.sees_all(space_id));
create policy "borrar tarjetas" on public.finance_cards for delete to authenticated using (private.sees_all(space_id));
create policy "ver pagos de tarjeta" on public.finance_card_payments for select to authenticated using (private.sees_all(space_id));
create policy "marcar pagos de tarjeta" on public.finance_card_payments for insert to authenticated with check (private.sees_all(space_id));
create policy "quitar pagos de tarjeta" on public.finance_card_payments for delete to authenticated using (private.sees_all(space_id));
revoke all on public.finance_balances, public.finance_cards, public.finance_card_payments from anon;
grant select, insert, update on public.finance_balances to authenticated;
grant select, insert, update, delete on public.finance_cards to authenticated;
grant select, insert, delete on public.finance_card_payments to authenticated;

-- El día p_dia dentro del mes de p_mes; si el mes es más corto, su último día. Strict: sin día de cobro no hay fecha (least ignora los nulos).
create or replace function private.dia_del_mes(p_mes date, p_dia int) returns date
language sql immutable strict set search_path to '' as $$
  select least(date_trunc('month', p_mes::timestamp)::date + p_dia - 1, (date_trunc('month', p_mes::timestamp) + interval '1 month')::date - 1)
$$;

-- El pago sin marcar más antiguo de una tarjeta, hasta el mes siguiente a p_hoy. La web hace la misma cuenta en lib/finanzas.ts (proximoPago).
create or replace function private.tarjeta_por_pagar(p_tarjeta uuid, p_hoy date) returns date
language sql stable security definer set search_path to '' as $$
  select min(x.vence) from (
    select m::date as mes, private.dia_del_mes(m::date, c.pay_day) as vence, c.starts_on
    from public.finance_cards c,
      generate_series(date_trunc('month', c.starts_on::timestamp), date_trunc('month', p_hoy::timestamp) + interval '1 month', interval '1 month') m
    where c.id = p_tarjeta
  ) x
  where x.vence >= x.starts_on
    and not exists (select 1 from public.finance_card_payments p where p.card_id = p_tarjeta and p.month = x.mes)
$$;

-- Avisos de tarjeta: 7, 5, 3 y 1 día antes, el mismo día y cada día de atraso hasta marcar el pago.
create or replace function private.card_reminders(p_hoy date default (now() at time zone 'America/Bogota')::date) returns integer
language plpgsql security definer set search_path to '' as $$
declare r record; u uuid; n int := 0; texto text;
begin
  for r in
    select c.id, c.space_id, regexp_replace(trim(c.name), '^tarjeta\s+(de\s+)?', '', 'i') as nombre, private.tarjeta_por_pagar(c.id, p_hoy) - p_hoy as faltan
    from public.finance_cards c join public.spaces s on s.id = c.space_id
    where c.last_notice_on is distinct from p_hoy and coalesce((s.modules->>'finance')::boolean, true)
  loop
    continue when r.faltan is null or (r.faltan > 0 and r.faltan not in (1, 3, 5, 7));
    texto := case
      when r.faltan = 7 then 'Tu tarjeta ' || r.nombre || ' se vence en una semana'
      when r.faltan in (3, 5) then 'Tu tarjeta ' || r.nombre || ' se vence en ' || r.faltan || ' días'
      when r.faltan = 1 then 'Tu tarjeta ' || r.nombre || ' se vence mañana'
      when r.faltan = 0 then 'Hoy toca pagar tu tarjeta ' || r.nombre
      when r.faltan = -1 then 'Llevas 1 día de atraso con el pago de tu tarjeta ' || r.nombre
      else 'Llevas ' || -r.faltan || ' días de atraso con el pago de tu tarjeta ' || r.nombre end;
    for u in select m.user_id from public.space_members m where m.space_id = r.space_id and m.role in ('owner', 'partner') loop
      perform private.notify(u, r.space_id, 'card', texto, jsonb_build_object('path', '/finanzas?espacio=' || r.space_id || '&vista=tarjetas'));
      n := n + 1;
    end loop;
    update public.finance_cards set last_notice_on = p_hoy where id = r.id;
  end loop;
  return n;
end $$;

-- Cobros en 3 días: ahora el día 31 también avisa en los meses cortos, y no avisa antes del primer cobro ni después del último.
create or replace function private.due_reminders() returns integer
language plpgsql security definer set search_path to '' as $$
declare r record; n int := 0; d date := (now() at time zone 'America/Bogota')::date; u uuid;
begin
  for r in select i.id, i.key, i.title, i.due_date, p.space_id from public.issues i join public.projects p on p.id = i.project_id
           where i.status <> 'done' and i.due_date between d and d + 1 loop
    for u in
      select coalesce(i2.assignee_id, i2.reporter_id) from public.issues i2 where i2.id = r.id and coalesce(i2.assignee_id, i2.reporter_id) is not null
      union
      select m.user_id from public.space_members m where m.space_id = r.space_id and m.role in ('owner', 'partner')
        and not exists (select 1 from public.issues i3 where i3.id = r.id and coalesce(i3.assignee_id, i3.reporter_id) is not null)
    loop
      perform private.notify(u, r.space_id, 'due', r.key || (case when r.due_date = d then ' vence hoy: ' else ' vence mañana: ' end) || r.title, jsonb_build_object('issue', r.key));
      n := n + 1;
    end loop;
  end loop;
  -- Cobros de suscripciones en 3 días
  for r in select f.id, f.concept, f.space_id from public.finance_entries f
           where f.status = 'active' and f.period = 'monthly' and private.dia_del_mes(d + 3, f.charge_day) = d + 3
             and (f.occurred_on is null or date_trunc('month', f.occurred_on::timestamp) <= d + 3)
             and (f.ends_on is null or f.ends_on >= d + 3) loop
    for u in select m.user_id from public.space_members m where m.space_id = r.space_id and m.role in ('owner', 'partner') loop
      perform private.notify(u, r.space_id, 'billing', 'En 3 días cobra ' || r.concept, jsonb_build_object('path', '/finanzas?espacio=' || r.space_id));
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;

revoke all on function private.dia_del_mes(date, int) from public;
revoke all on function private.tarjeta_por_pagar(uuid, date) from public;
revoke all on function private.card_reminders(date) from public;
revoke all on function private.due_reminders() from public;

-- Todos los días a las 7:00 en Bogotá, igual que los vencimientos.
select cron.unschedule('orbita-recordatorios-tarjetas') where exists (select 1 from cron.job where jobname = 'orbita-recordatorios-tarjetas');
select cron.schedule('orbita-recordatorios-tarjetas', '0 12 * * *', 'select private.card_reminders()');
