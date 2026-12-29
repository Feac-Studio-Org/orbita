-- Aviso (en Órbita y en el celular) cuando una persona escribe a una cuenta de trabajo de la Bandeja.
-- Los correos automáticos (bancos, boletines, códigos de ingreso, pruebas propias) no avisan.
create or replace function private.correo_de_persona(p_de text, p_nombre text, p_asunto text, p_carpeta text) returns boolean
language sql immutable set search_path to '' as $$
  select p_de like '%@%'
    and lower(p_carpeta) !~ '(newsletter|bolet|spam|no deseado|promo|notificaci|enviado|sent|borrador|draft|papelera|trash)'
    and split_part(lower(p_de), '@', 1) !~ '(no-?_?reply|no-?_?respond|donotreply|notific|notify|alert|comunicacion|newsletter|bolet|mailer|bounce|postmaster|marketing|vinculacionclientes|^welcome|^bienvenid)'
    and split_part(lower(p_de), '@', 2) !~ '(^|\.)(zohocorp\.com|zohoaccounts\.com|zoho\.com|bold\.co|boldcf\.co)$'
    -- Los programas del estudio escriben desde su propio correo: avisan los pagos y mensajes, no los códigos ni las pruebas.
    and not (lower(p_de) in ('feacstudio@gmail.com', 'franed@feac.app', 'feac@feac.app', 'contacto@feac.app')
             and lower(coalesce(p_asunto, '')) ~ '(confirma tu correo|tu código|contraseña|prueba|usó un código)');
$$;

create or replace function private.avisar_correo() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if new.unread and new.sent_at > now() - interval '1 day'
     and private.correo_de_persona(new.from_email, new.from_name, new.subject, new.folder)
     and exists (select 1 from public.mail_accounts a where a.id = new.account_id and a.label = 'trabajo') then
    perform private.notify(new.user_id, null, 'mail',
      case when lower(new.from_email) in ('feacstudio@gmail.com', 'franed@feac.app', 'feac@feac.app', 'contacto@feac.app') then coalesce(nullif(trim(new.subject), ''), 'Correo sin asunto')
        else 'Te escribió ' || coalesce(nullif(trim(new.from_name), ''), new.from_email) || ': ' || coalesce(nullif(trim(new.subject), ''), 'sin asunto') end,
      jsonb_build_object('path', '/bandeja'));
  end if;
  return new;
exception when others then
  return new; -- un aviso que falla nunca debe impedir que se guarde el correo
end $$;
revoke all on function private.correo_de_persona(text, text, text, text), private.avisar_correo() from public;

drop trigger if exists avisar_correo on public.mail_messages;
create trigger avisar_correo after insert on public.mail_messages for each row execute function private.avisar_correo();
