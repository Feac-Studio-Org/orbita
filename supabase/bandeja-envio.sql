-- Envío de correos desde la Bandeja: borradores, aprobación en pantalla y registro de lo enviado.
-- La IA conectada solo escribe borradores. Enviar exige la sesión de la persona y la versión exacta que revisó.

alter table public.mail_accounts add column if not exists can_send boolean not null default false;

create table if not exists public.mail_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  account_id uuid not null references public.mail_accounts on delete cascade,
  reply_to uuid references public.mail_messages on delete set null,
  to_addrs text not null default '',
  cc_addrs text not null default '',
  subject text not null default '' check (length(subject) <= 300),
  body text not null default '' check (length(body) <= 50000),
  status text not null default 'draft' check (status in ('draft', 'sending', 'sent', 'failed', 'unknown')),
  version int not null default 1,
  origin text not null default 'person' check (origin in ('person', 'assistant')),
  error text,
  approved_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mail_drafts_user on public.mail_drafts (user_id, updated_at desc);
create index if not exists mail_drafts_account on public.mail_drafts (account_id);
create index if not exists mail_drafts_reply on public.mail_drafts (reply_to) where reply_to is not null;

-- «Ana <ana@x.co>; luis@y.co» queda como «ana@x.co, luis@y.co». Si algo no es una dirección, lo dice.
create or replace function private.mail_direcciones(p text)
returns text language plpgsql immutable set search_path = '' as $$
declare t text; r text[] := '{}';
begin
  foreach t in array regexp_split_to_array(coalesce(p, ''), '[,;\n\r]+') loop
    t := lower(trim(coalesce(substring(t from '<([^<>]*)>\s*$'), t)));
    continue when t = '';
    if t !~ '^[a-z0-9._%+''-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$' then raise exception 'Esta dirección no es válida: %', left(t, 80); end if;
    if not t = any (r) then r := r || t; end if;
  end loop;
  if cardinality(r) > 20 then raise exception 'Son demasiadas direcciones: máximo 20 por correo.'; end if;
  return array_to_string(r, ', ');
end $$;

-- Deja limpio lo que se guarda y sube la versión con cada cambio: así nunca sale un texto distinto del que se revisó.
create or replace function private.mail_draft_revisar()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.mail_accounts a where a.id = new.account_id and a.user_id = new.user_id) then
    raise exception 'Esa cuenta de correo no es tuya.';
  end if;
  if new.reply_to is not null and not exists (select 1 from public.mail_messages m where m.id = new.reply_to and m.user_id = new.user_id and m.account_id = new.account_id) then
    raise exception 'La respuesta debe salir de la misma cuenta que recibió el correo.';
  end if;
  new.to_addrs := private.mail_direcciones(new.to_addrs);
  new.cc_addrs := private.mail_direcciones(new.cc_addrs);
  new.subject := trim(regexp_replace(new.subject, '[\r\n\t]+', ' ', 'g'));
  new.body := replace(new.body, E'\r\n', E'\n');
  new.updated_at := now();
  if tg_op = 'UPDATE' and (new.account_id, new.to_addrs, new.cc_addrs, new.subject, new.body) is distinct from (old.account_id, old.to_addrs, old.cc_addrs, old.subject, old.body) then
    new.version := old.version + 1;
  end if;
  return new;
end $$;
drop trigger if exists mail_draft_revisar on public.mail_drafts;
create trigger mail_draft_revisar before insert or update on public.mail_drafts for each row execute function private.mail_draft_revisar();

alter table public.mail_drafts enable row level security;
drop policy if exists mail_drafts_ver on public.mail_drafts;
create policy mail_drafts_ver on public.mail_drafts for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists mail_drafts_crear on public.mail_drafts;
create policy mail_drafts_crear on public.mail_drafts for insert to authenticated with check (user_id = (select auth.uid()) and status = 'draft');
-- Lo que ya salió, o puede haber salido, no se reescribe.
drop policy if exists mail_drafts_editar on public.mail_drafts;
create policy mail_drafts_editar on public.mail_drafts for update to authenticated
  using (user_id = (select auth.uid()) and status in ('draft', 'failed')) with check (user_id = (select auth.uid()) and status = 'draft');
drop policy if exists mail_drafts_borrar on public.mail_drafts;
create policy mail_drafts_borrar on public.mail_drafts for delete to authenticated using (user_id = (select auth.uid()) and status in ('draft', 'failed'));
revoke all on public.mail_drafts from anon;
grant select, insert, update, delete on public.mail_drafts to authenticated;

-- Aparta un borrador para enviarlo. Dos clics, dos pestañas o un reintento: solo el primero lo consigue.
create or replace function public.mail_draft_take(p_id uuid, p_version int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare d public.mail_drafts; a public.mail_accounts;
begin
  select * into d from public.mail_drafts where id = p_id and user_id = auth.uid() for update;
  if d.id is null then raise exception 'Ese borrador ya no existe.'; end if;
  if d.status = 'sent' then raise exception 'Este correo ya se había enviado.'; end if;
  if d.status not in ('draft', 'failed') then raise exception 'Este correo ya se está enviando.'; end if;
  if d.version <> p_version then raise exception 'El borrador cambió después de que lo revisaste. Léelo otra vez antes de enviarlo.'; end if;
  if d.to_addrs = '' then raise exception 'Falta el destinatario.'; end if;
  if trim(d.body) = '' then raise exception 'El correo está vacío.'; end if;
  select * into a from public.mail_accounts where id = d.account_id;
  if not a.can_send then raise exception 'Esta cuenta solo lee. Activa el envío en Cuentas y reglas.'; end if;
  update public.mail_drafts set status = 'sending', approved_at = now(), error = null where id = d.id;
  return jsonb_build_object('cuenta', a.id, 'proveedor', a.provider, 'de', a.email, 'para', d.to_addrs, 'cc', d.cc_addrs, 'asunto', d.subject, 'cuerpo', d.body,
    'responde', (select m.remote_id from public.mail_messages m where m.id = d.reply_to));
end $$;

-- Cómo terminó: 'sent', 'failed' (no salió) o 'unknown' (no se sabe: nunca se reintenta solo).
create or replace function public.mail_draft_done(p_id uuid, p_status text, p_error text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_status not in ('sent', 'failed', 'unknown') then raise exception 'Estado no válido'; end if;
  update public.mail_drafts set status = p_status, error = left(p_error, 300), sent_at = case when p_status = 'sent' then now() end
  where id = p_id and user_id = auth.uid() and status = 'sending';
end $$;

-- La persona miró su carpeta de enviados y dice si salió. También sirve para un envío que quedó a medias.
create or replace function public.mail_draft_resolve(p_id uuid, p_sent boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.mail_drafts set status = case when p_sent then 'sent' else 'draft' end, error = null, sent_at = case when p_sent then coalesce(approved_at, now()) end
  where id = p_id and user_id = auth.uid() and (status = 'unknown' or (status = 'sending' and approved_at < now() - interval '3 minutes'));
  if not found then raise exception 'Este correo todavía se está enviando o ya quedó resuelto.'; end if;
end $$;
revoke all on function public.mail_draft_take(uuid, int), public.mail_draft_done(uuid, text, text), public.mail_draft_resolve(uuid, boolean) from public, anon;
grant execute on function public.mail_draft_take(uuid, int), public.mail_draft_done(uuid, text, text), public.mail_draft_resolve(uuid, boolean) to authenticated;

-- Conexión desde la app de escritorio: el pase recuerda si se pidió permiso para enviar.
alter table private.bandeja_pases add column if not exists enviar boolean not null default false;
drop function if exists public.bandeja_pase_crear(text, text);
create or replace function public.bandeja_pase_crear(p_proveedor text, p_etiqueta text, p_enviar boolean default false)
returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); p text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if uid is null then raise exception 'Inicia sesión en Órbita'; end if;
  delete from private.bandeja_pases where vence < now() - interval '1 day';
  insert into private.bandeja_pases (pase, user_id, proveedor, etiqueta, enviar) values (p, uid, p_proveedor, p_etiqueta, coalesce(p_enviar, false));
  return p;
end $$;
create or replace function public.bandeja_pase_ver(p_pase text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('proveedor', proveedor, 'etiqueta', etiqueta, 'enviar', enviar) from private.bandeja_pases
  where pase = p_pase and not usado and vence > now()
$$;
drop function if exists public.bandeja_pase_cuenta(text, text, text, text);
create or replace function public.bandeja_pase_cuenta(p_pase text, p_proveedor text, p_email text, p_secret text, p_enviar boolean default false)
returns text language plpgsql security definer set search_path = '' as $$
declare t private.bandeja_pases; aid uuid; n int;
begin
  update private.bandeja_pases set usado = true where pase = p_pase and not usado and vence > now() and proveedor = p_proveedor returning * into t;
  if t.pase is null then raise exception 'La conexión venció. Vuelve a Órbita e intenta de nuevo.'; end if;
  select id into aid from public.mail_accounts where user_id = t.user_id and provider = p_proveedor and email = lower(p_email);
  if aid is null then
    select count(*) into n from public.mail_accounts where user_id = t.user_id;
    insert into public.mail_accounts (user_id, provider, email, label, color, position, can_send)
    values (t.user_id, p_proveedor, lower(p_email), t.etiqueta,
      (array['#9f8fe8', '#6fc3a8', '#e8b86f', '#e88f8f', '#7fb2e8', '#c9c9c9'])[n % 6 + 1], n, coalesce(p_enviar, false))
    returning id into aid;
  else
    update public.mail_accounts set last_error = null, can_send = coalesce(p_enviar, false) where id = aid;
  end if;
  insert into private.mail_credentials (account_id, secret) values (aid, p_secret)
  on conflict (account_id) do update set secret = excluded.secret, updated_at = now();
  return lower(p_email);
end $$;
revoke all on function public.bandeja_pase_crear(text, text, boolean) from public, anon;
grant execute on function public.bandeja_pase_crear(text, text, boolean) to authenticated;
revoke all on function public.bandeja_pase_cuenta(text, text, text, text, boolean) from public;
grant execute on function public.bandeja_pase_cuenta(text, text, text, text, boolean) to anon, authenticated;

-- Herramientas de la IA: crear, cambiar y ver borradores. No hay ninguna para enviar.
create or replace function private.mcp_borrador_json(d public.mail_drafts)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', d.id, 'cuenta', (select coalesce(nullif(a.name, ''), a.email) from public.mail_accounts a where a.id = d.account_id),
    'para', d.to_addrs, 'con_copia', nullif(d.cc_addrs, ''), 'asunto', d.subject, 'texto', d.body, 'responde_a', d.reply_to,
    'estado', case d.status when 'draft' then 'borrador' when 'failed' then 'no salió' when 'sent' then 'enviado' when 'sending' then 'enviando' else 'por comprobar' end,
    'enviado', to_char(d.sent_at at time zone 'America/Bogota', 'YYYY-MM-DD HH24:MI'),
    'revisar_en', 'https://orbita.feac.app/bandeja/borradores/' || d.id)
$$;
create or replace function private.mcp_puede_escribir(uid uuid) returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce((select can_write from public.assistant_settings where user_id = uid), false) then raise exception 'el asistente no tiene permiso para crear'; end if;
end $$;

create or replace function public.mcp_crear_borrador(p_token text, p_cuenta text, p_para text, p_asunto text, p_texto text, p_cc text default null, p_responde_a text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.token_user(p_token); aid uuid; mid uuid; n int; d public.mail_drafts; m public.mail_messages;
begin
  perform private.mcp_puede_escribir(uid);
  if nullif(trim(coalesce(p_responde_a, '')), '') is not null then
    select * into m from public.mail_messages where id::text = lower(trim(p_responde_a)) and user_id = uid;
    if m.id is null then raise exception 'Ese correo no está en tu bandeja.'; end if;
    aid := m.account_id; mid := m.id;
  else
    select count(*), min(id::text)::uuid into n, aid from public.mail_accounts
    where user_id = uid and (name ilike trim(coalesce(p_cuenta, '')) or email = lower(trim(coalesce(p_cuenta, ''))));
    if n <> 1 then raise exception 'Di desde qué cuenta sale. Las tuyas: %', (select string_agg(coalesce(nullif(name, '') || ' (' || email || ')', email), ', ' order by position) from public.mail_accounts where user_id = uid); end if;
  end if;
  insert into public.mail_drafts (user_id, account_id, reply_to, to_addrs, cc_addrs, subject, body, origin)
  values (uid, aid, mid, coalesce(nullif(trim(coalesce(p_para, '')), ''), m.from_email, ''), coalesce(p_cc, ''),
    coalesce(nullif(trim(coalesce(p_asunto, '')), ''), case when mid is null then '' when m.subject ~* '^\s*re:' then m.subject else 'Re: ' || m.subject end), coalesce(p_texto, ''), 'assistant')
  returning * into d;
  return private.mcp_borrador_json(d);
end $$;

create or replace function public.mcp_editar_borrador(p_token text, p_id text, p_para text default null, p_asunto text default null, p_texto text default null, p_cc text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.token_user(p_token); d public.mail_drafts;
begin
  perform private.mcp_puede_escribir(uid);
  update public.mail_drafts set to_addrs = coalesce(p_para, to_addrs), subject = coalesce(p_asunto, subject), body = coalesce(p_texto, body), cc_addrs = coalesce(p_cc, cc_addrs),
    status = 'draft', error = null, origin = 'assistant'
  where id::text = lower(trim(p_id)) and user_id = uid and status in ('draft', 'failed') returning * into d;
  if d.id is null then raise exception 'Ese borrador no existe o ya se envió.'; end if;
  return private.mcp_borrador_json(d);
end $$;

create or replace function public.mcp_borradores(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.token_user(p_token);
begin
  return (select coalesce(jsonb_agg(private.mcp_borrador_json(x) order by x.updated_at desc), '[]') from (select * from public.mail_drafts where user_id = uid order by updated_at desc limit 30) x);
end $$;
revoke all on function private.mcp_borrador_json(public.mail_drafts), private.mcp_puede_escribir(uuid) from public;
revoke all on function public.mcp_crear_borrador(text, text, text, text, text, text, text), public.mcp_editar_borrador(text, text, text, text, text, text), public.mcp_borradores(text) from public;
grant execute on function public.mcp_crear_borrador(text, text, text, text, text, text, text), public.mcp_editar_borrador(text, text, text, text, text, text), public.mcp_borradores(text) to anon, authenticated;
