-- Finanzas: ingresos además de gastos, y metas de ahorro con sus aportes (10 dic 2026).
alter table public.finance_entries add column if not exists kind text not null default 'expense';
alter table public.finance_entries drop constraint if exists finance_entries_kind_check;
alter table public.finance_entries add constraint finance_entries_kind_check check (kind in ('expense','income'));

create table if not exists public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  name text not null,
  target numeric not null default 0 check (target >= 0),
  currency text not null default 'COP',
  due_on date,
  note text not null default '',
  done boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.savings_moves (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.savings_goals(id) on delete cascade,
  space_id uuid not null references public.spaces(id) on delete cascade,
  amount numeric not null, -- positivo: aporte; negativo: retiro
  occurred_on date not null default (now() at time zone 'America/Bogota')::date,
  note text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists savings_goals_space on public.savings_goals(space_id);
create index if not exists savings_moves_goal on public.savings_moves(goal_id);
create index if not exists savings_moves_space on public.savings_moves(space_id, occurred_on);

-- Mismas reglas que finance_entries: solo dueños y socios del espacio.
alter table public.savings_goals enable row level security;
alter table public.savings_moves enable row level security;
create policy "ver ahorro" on public.savings_goals for select using (private.sees_all(space_id));
create policy "crear ahorro" on public.savings_goals for insert with check (private.sees_all(space_id));
create policy "editar ahorro" on public.savings_goals for update using (private.sees_all(space_id)) with check (private.sees_all(space_id));
create policy "borrar ahorro" on public.savings_goals for delete using (private.sees_all(space_id));
create policy "ver aportes" on public.savings_moves for select using (private.sees_all(space_id));
create policy "crear aportes" on public.savings_moves for insert with check (private.sees_all(space_id) and exists (select 1 from public.savings_goals g where g.id = goal_id and g.space_id = savings_moves.space_id));
create policy "borrar aportes" on public.savings_moves for delete using (private.sees_all(space_id));
grant select, insert, update, delete on public.savings_goals, public.savings_moves to authenticated;
