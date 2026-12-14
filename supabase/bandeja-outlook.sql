-- Outlook (Microsoft Graph) en la Bandeja: nuevo proveedor 'microsoft'.
-- Microsoft cambia la llave en cada uso, así que la revisión automática también guarda la llave nueva.

alter table public.mail_accounts drop constraint if exists mail_accounts_provider_check;
alter table public.mail_accounts add constraint mail_accounts_provider_check check (provider in ('zoho', 'google', 'microsoft', 'imap'));
alter table private.bandeja_pases drop constraint if exists bandeja_pases_proveedor_check;
alter table private.bandeja_pases add constraint bandeja_pases_proveedor_check check (proveedor in ('zoho', 'google', 'microsoft'));

drop function if exists public.bandeja_cron_guardar(text, uuid, jsonb, jsonb, jsonb, text);
-- Guarda lo que se trajo de una cuenta (y la llave nueva si el proveedor la cambió, como Microsoft), o el error. Devuelve cuántos correos nuevos quedaron.
create or replace function public.bandeja_cron_guardar(p_clave text, p_cuenta uuid, p_correos jsonb, p_no_leidos jsonb, p_cursor jsonb, p_error text, p_secret text default null)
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
  if p_secret is not null then
    update private.mail_credentials set secret = p_secret, updated_at = now() where account_id = p_cuenta;
  end if;
  update public.mail_accounts set sync_cursor = coalesce(p_cursor, sync_cursor), last_sync = now(), last_error = null where id = p_cuenta;
  return n;
end $$;

revoke all on function public.bandeja_cron_guardar(text, uuid, jsonb, jsonb, jsonb, text, text) from public;
grant execute on function public.bandeja_cron_guardar(text, uuid, jsonb, jsonb, jsonb, text, text) to anon, authenticated;
