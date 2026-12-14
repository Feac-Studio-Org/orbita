-- Herramientas de correo del servidor MCP (ver lib/mcp-tools.ts).
-- Solo leen la Bandeja de quien es dueño del token: remitente, asunto, resumen, fecha, estado y enlace.

create or replace function private.mcp_correo_json(m public.mail_messages, a public.mail_accounts)
returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object(
    'cuenta', coalesce(nullif(a.name, ''), a.email), 'grupo', a.label,
    'de', nullif(m.from_name, ''), 'correo_de', m.from_email,
    'asunto', m.subject, 'resumen', m.snippet, 'carpeta', m.folder,
    'fecha', to_char(m.sent_at at time zone 'America/Bogota', 'YYYY-MM-DD HH24:MI'),
    'sin_leer', m.unread, 'adjuntos', m.has_attachments, 'enlace', m.web_url,
    'proyecto', (select p.key from public.projects p where p.id = m.project_id))
$$;

-- Correos recientes, filtrables por cuenta (nombre o correo), grupo, sin leer y días hacia atrás.
create or replace function public.mcp_correos(p_token text, p_cuenta text default null, p_grupo text default null,
  p_sin_leer boolean default false, p_dias int default 7, p_limite int default 30)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare uid uuid := private.token_user(p_token);
  desde timestamptz := now() - make_interval(days => least(greatest(coalesce(p_dias, 7), 1), 365));
  lim int := least(greatest(coalesce(p_limite, 30), 1), 100);
begin
  return jsonb_build_object(
    'cuentas', (select coalesce(jsonb_agg(jsonb_build_object('cuenta', coalesce(nullif(a.name, ''), a.email), 'correo', a.email,
        'grupo', a.label, 'revisada', to_char(a.last_sync at time zone 'America/Bogota', 'YYYY-MM-DD HH24:MI'), 'error', a.last_error,
        'sin_leer', (select count(*) from public.mail_messages m where m.account_id = a.id and m.unread)) order by a.position), '[]')
      from public.mail_accounts a where a.user_id = uid),
    'correos', (select coalesce(jsonb_agg(x.j order by x.sent_at desc), '[]') from (
      select private.mcp_correo_json(m, a) j, m.sent_at
      from public.mail_messages m join public.mail_accounts a on a.id = m.account_id
      where m.user_id = uid and a.user_id = uid and m.sent_at >= desde
        and (p_cuenta is null or a.name ilike p_cuenta or a.email ilike '%' || p_cuenta || '%')
        and (p_grupo is null or a.label = lower(p_grupo))
        and (not coalesce(p_sin_leer, false) or m.unread)
      order by m.sent_at desc limit lim) x));
end $$;

-- Busca por texto en remitente, asunto y resumen.
create or replace function public.mcp_buscar_correos(p_token text, p_texto text, p_cuenta text default null,
  p_dias int default 90, p_limite int default 30)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare uid uuid := private.token_user(p_token);
  desde timestamptz := now() - make_interval(days => least(greatest(coalesce(p_dias, 90), 1), 3650));
  lim int := least(greatest(coalesce(p_limite, 30), 1), 100);
  t text := '%' || replace(replace(replace(coalesce(trim(p_texto), ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  if length(trim(coalesce(p_texto, ''))) = 0 then raise exception 'Falta el texto a buscar'; end if;
  return (select coalesce(jsonb_agg(x.j order by x.sent_at desc), '[]') from (
    select private.mcp_correo_json(m, a) j, m.sent_at
    from public.mail_messages m join public.mail_accounts a on a.id = m.account_id
    where m.user_id = uid and a.user_id = uid and m.sent_at >= desde
      and (p_cuenta is null or a.name ilike p_cuenta or a.email ilike '%' || p_cuenta || '%')
      and (m.from_name ilike t or m.from_email ilike t or m.subject ilike t or m.snippet ilike t)
    order by m.sent_at desc limit lim) x);
end $$;

revoke all on function private.mcp_correo_json(public.mail_messages, public.mail_accounts) from public;
grant execute on function public.mcp_correos(text, text, text, boolean, int, int) to anon, authenticated;
grant execute on function public.mcp_buscar_correos(text, text, text, int, int) to anon, authenticated;
