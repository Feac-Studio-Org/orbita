-- ORB-50: conexión de cada persona con G-gesti CRM para ver sus ventas en Mi día.
-- Solo guarda el token de integración (de solo lectura), cifrado con BANDEJA_CLAVE en el servidor, en el esquema privado.
-- Los datos del CRM no se copian: se leen al abrir Mi día.

create schema if not exists private;

create table if not exists private.crm_connections (
  user_id uuid primary key references auth.users on delete cascade,
  secret text not null,          -- JSON cifrado (AES-256-GCM) con el token
  updated_at timestamptz not null default now()
);
alter table private.crm_connections enable row level security;
revoke all on private.crm_connections from public, anon, authenticated;

create or replace function public.crm_guardar(p_secret text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sin sesión'; end if;
  if p_secret is null or p_secret not like 'v1.%' or length(p_secret) > 2000 then raise exception 'Llave sin cifrar'; end if;
  insert into private.crm_connections (user_id, secret) values (auth.uid(), p_secret)
  on conflict (user_id) do update set secret = excluded.secret, updated_at = now();
end $$;

create or replace function public.crm_leer()
returns text language sql stable security definer set search_path = '' as $$
  select secret from private.crm_connections where user_id = auth.uid();
$$;

create or replace function public.crm_quitar()
returns void language sql security definer set search_path = '' as $$
  delete from private.crm_connections where user_id = auth.uid();
$$;

revoke all on function public.crm_guardar(text) from public, anon;
revoke all on function public.crm_leer() from public, anon;
revoke all on function public.crm_quitar() from public, anon;
grant execute on function public.crm_guardar(text) to authenticated;
grant execute on function public.crm_leer() to authenticated;
grant execute on function public.crm_quitar() to authenticated;
