-- Revisión automática de la Bandeja cada 15 minutos, aunque nadie la tenga abierta.
-- pg_cron llama a /api/bandeja/cron con una clave que solo vive en Vault. El servidor usa la llave pública,
-- así que todo lo que necesita pasa por estas dos funciones, que primero comprueban esa clave.

select vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'bandeja_cron',
  'Clave del aviso de pg_cron a /api/bandeja/cron')
where not exists (select 1 from vault.secrets where name = 'bandeja_cron');

create or replace function private.bandeja_cron_ok(p_clave text) returns boolean
language sql stable security definer set search_path to '' as $$
  select p_clave is not null and length(p_clave) >= 32
    and exists (select 1 from vault.decrypted_secrets where name = 'bandeja_cron' and decrypted_secret = p_clave)
$$;

-- Cuentas que toca revisar (las que no se revisaron en los últimos 10 minutos), con su llave cifrada y las reglas de su dueño.
create or replace function public.bandeja_cron_cuentas(p_clave text) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if not private.bandeja_cron_ok(p_clave) then raise exception 'clave no válida'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(a) || jsonb_build_object('secret', c.secret,
      'reglas', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'field', r.field, 'contains', r.contains, 'project_id', r.project_id, 'position', r.position)), '[]')
                 from public.mail_rules r where r.user_id = a.user_id))), '[]')
    from public.mail_accounts a join private.mail_credentials c on c.account_id = a.id
    where a.last_sync is null or a.last_sync < now() - interval '10 minutes');
end $$;

-- Guarda lo que se trajo de una cuenta, o el error. Devuelve cuántos correos nuevos quedaron.
create or replace function public.bandeja_cron_guardar(p_clave text, p_cuenta uuid, p_correos jsonb, p_no_leidos jsonb, p_cursor jsonb, p_error text)
returns int language plpgsql security definer set search_path to '' as $$
declare uid uuid; n int := 0;
begin
  if not private.bandeja_cron_ok(p_clave) then raise exception 'clave no válida'; end if;
  select user_id into uid from public.mail_accounts where id = p_cuenta;
  if uid is null then raise exception 'cuenta no encontrada'; end if;
  if p_error is not null then
    update public.mail_accounts set last_sync = now(), last_error = left(p_error, 300) where id = p_cuenta;
    return 0;
  end if;
  insert into public.mail_messages (account_id, user_id, remote_id, folder, from_name, from_email, subject, snippet, sent_at, unread, has_attachments, web_url, project_id)
  select p_cuenta, uid, x.remote_id, coalesce(x.folder, ''), coalesce(x.from_name, ''), coalesce(x.from_email, ''), coalesce(x.subject, ''), coalesce(x.snippet, ''),
    x.sent_at, coalesce(x.unread, false), coalesce(x.has_attachments, false), x.web_url,
    (select r.project_id from public.mail_rules r where r.user_id = uid and r.project_id = x.project_id limit 1)
  from jsonb_to_recordset(coalesce(p_correos, '[]')) as x(remote_id text, folder text, from_name text, from_email text, subject text, snippet text,
    sent_at timestamptz, unread boolean, has_attachments boolean, web_url text, project_id uuid)
  where x.remote_id is not null and x.sent_at is not null
  on conflict (account_id, remote_id) do nothing;
  get diagnostics n = row_count;
  if p_no_leidos is not null and p_no_leidos ? 'desde' then
    update public.mail_messages set unread = false
      where account_id = p_cuenta and unread and sent_at >= (p_no_leidos->>'desde')::timestamptz
        and remote_id <> all (array(select jsonb_array_elements_text(coalesce(p_no_leidos->'ids', '[]'))));
    update public.mail_messages set unread = true
      where account_id = p_cuenta and not unread and remote_id = any (array(select jsonb_array_elements_text(coalesce(p_no_leidos->'ids', '[]'))));
  end if;
  update public.mail_accounts set sync_cursor = coalesce(p_cursor, sync_cursor), last_sync = now(), last_error = null where id = p_cuenta;
  return n;
end $$;

revoke all on function private.bandeja_cron_ok(text) from public;
revoke all on function public.bandeja_cron_cuentas(text) from public;
revoke all on function public.bandeja_cron_guardar(text, uuid, jsonb, jsonb, jsonb, text) from public;
grant execute on function public.bandeja_cron_cuentas(text) to anon, authenticated;
grant execute on function public.bandeja_cron_guardar(text, uuid, jsonb, jsonb, jsonb, text) to anon, authenticated;

select cron.unschedule('orbita-bandeja') where exists (select 1 from cron.job where jobname = 'orbita-bandeja');
select cron.schedule('orbita-bandeja', '*/15 * * * *', $cron$
  select net.http_post(
    url := 'https://orbita-feac.vercel.app/api/bandeja/cron',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-clave', (select decrypted_secret from vault.decrypted_secrets where name = 'bandeja_cron')),
    body := '{}'::jsonb, timeout_milliseconds := 5000)
$cron$);
