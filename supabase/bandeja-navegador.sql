-- Conectar una cuenta de correo desde el navegador del sistema (app de escritorio), donde ya están abiertas las cuentas.
-- La app pide un pase de un solo uso (10 minutos) con la sesión de Órbita; el navegador lo lleva hasta la vuelta
-- de Google o Zoho, y con él se guarda la cuenta a nombre de quien lo pidió, sin iniciar sesión en Órbita allí.

create table if not exists private.bandeja_pases (
  pase text primary key,
  user_id uuid not null references auth.users on delete cascade,
  proveedor text not null check (proveedor in ('zoho', 'google')),
  etiqueta text not null check (etiqueta in ('trabajo', 'estudio', 'personal', 'otro')),
  vence timestamptz not null default now() + interval '10 minutes',
  usado boolean not null default false
);

create or replace function public.bandeja_pase_crear(p_proveedor text, p_etiqueta text) returns text
language plpgsql security definer set search_path to '' as $$
declare uid uuid := auth.uid(); p text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if uid is null then raise exception 'Inicia sesión en Órbita'; end if;
  delete from private.bandeja_pases where vence < now() - interval '1 day';
  insert into private.bandeja_pases (pase, user_id, proveedor, etiqueta) values (p, uid, p_proveedor, p_etiqueta);
  return p;
end $$;

-- Para empezar la conexión en el navegador: qué proveedor y grupo trae el pase (sin gastarlo).
create or replace function public.bandeja_pase_ver(p_pase text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('proveedor', proveedor, 'etiqueta', etiqueta) from private.bandeja_pases
  where pase = p_pase and not usado and vence > now()
$$;

-- En la vuelta: gasta el pase y guarda la cuenta (o renueva su llave si ya estaba).
create or replace function public.bandeja_pase_cuenta(p_pase text, p_proveedor text, p_email text, p_secret text) returns text
language plpgsql security definer set search_path to '' as $$
declare t private.bandeja_pases; aid uuid; n int;
begin
  update private.bandeja_pases set usado = true where pase = p_pase and not usado and vence > now() and proveedor = p_proveedor returning * into t;
  if t.pase is null then raise exception 'La conexión venció. Vuelve a Órbita e intenta de nuevo.'; end if;
  select id into aid from public.mail_accounts where user_id = t.user_id and provider = p_proveedor and email = lower(p_email);
  if aid is null then
    select count(*) into n from public.mail_accounts where user_id = t.user_id;
    insert into public.mail_accounts (user_id, provider, email, label, color, position)
    values (t.user_id, p_proveedor, lower(p_email), t.etiqueta,
      (array['#9f8fe8', '#6fc3a8', '#e8b86f', '#e88f8f', '#7fb2e8', '#c9c9c9'])[n % 6 + 1], n)
    returning id into aid;
  else
    update public.mail_accounts set last_error = null where id = aid;
  end if;
  insert into private.mail_credentials (account_id, secret) values (aid, p_secret)
  on conflict (account_id) do update set secret = excluded.secret, updated_at = now();
  return lower(p_email);
end $$;

revoke all on function public.bandeja_pase_crear(text, text) from public, anon;
revoke all on function public.bandeja_pase_ver(text) from public;
revoke all on function public.bandeja_pase_cuenta(text, text, text, text) from public;
grant execute on function public.bandeja_pase_crear(text, text) to authenticated;
grant execute on function public.bandeja_pase_ver(text) to anon, authenticated;
grant execute on function public.bandeja_pase_cuenta(text, text, text, text) to anon, authenticated;
