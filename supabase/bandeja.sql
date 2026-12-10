-- Bandeja: correos de varias cuentas (Zoho, Gmail o IMAP) dentro de Órbita.
-- Solo se guarda lo necesario para filtrar: remitente, asunto, inicio del texto, carpeta, fecha y si hay adjuntos.
-- Las llaves de acceso van cifradas (BANDEJA_CLAVE en el servidor) en el esquema privado, que la API no expone.

create schema if not exists private;

create table if not exists public.mail_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  provider text not null check (provider in ('zoho', 'google', 'imap')),
  email text not null,
  label text not null default 'personal' check (label in ('trabajo', 'estudio', 'personal', 'otro')),
  name text not null default '',
  color text not null default '#9f8fe8',
  position int not null default 0,
  sync_cursor jsonb not null default '{}'::jsonb,
  last_sync timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  unique (user_id, provider, email)
);

create table if not exists private.mail_credentials (
  account_id uuid primary key references public.mail_accounts on delete cascade,
  secret text not null,          -- JSON cifrado (AES-256-GCM) con el token o la contraseña
  updated_at timestamptz not null default now()
);

create table if not exists public.mail_messages (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.mail_accounts on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  remote_id text not null,
  folder text not null default '',
  from_name text not null default '',
  from_email text not null default '',
  subject text not null default '',
  snippet text not null default '',
  sent_at timestamptz not null,
  unread boolean not null default false,
  has_attachments boolean not null default false,
  web_url text,
  project_id uuid references public.projects on delete set null,
  project_manual boolean not null default false,
  created_at timestamptz not null default now(),
  unique (account_id, remote_id)
);
create index if not exists mail_messages_user_date on public.mail_messages (user_id, sent_at desc);
create index if not exists mail_messages_project on public.mail_messages (project_id) where project_id is not null;

create table if not exists public.mail_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  field text not null check (field in ('from', 'subject', 'folder', 'account')),
  contains text not null check (length(trim(contains)) > 0),
  project_id uuid not null references public.projects on delete cascade,
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists mail_rules_user on public.mail_rules (user_id);
create index if not exists mail_rules_project on public.mail_rules (project_id);

alter table public.mail_accounts enable row level security;
alter table public.mail_messages enable row level security;
alter table public.mail_rules enable row level security;

-- Cada persona ve y cambia solo lo suyo. Un proyecto solo se puede asignar si la persona lo ve
-- (la subconsulta a projects respeta sus propias reglas de acceso).
drop policy if exists mail_accounts_own on public.mail_accounts;
create policy mail_accounts_own on public.mail_accounts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists mail_messages_own on public.mail_messages;
create policy mail_messages_own on public.mail_messages for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.mail_accounts a where a.id = account_id and a.user_id = (select auth.uid()))
    and (project_id is null or exists (select 1 from public.projects p where p.id = project_id))
  );

drop policy if exists mail_rules_own on public.mail_rules;
create policy mail_rules_own on public.mail_rules for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.projects p where p.id = project_id));

-- Llaves: solo el dueño de la cuenta las guarda o las lee, y solo desde el servidor de Órbita.
create or replace function public.mail_save_secret(p_account uuid, p_secret text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.mail_accounts where id = p_account and user_id = auth.uid()) then
    raise exception 'Cuenta no encontrada';
  end if;
  insert into private.mail_credentials (account_id, secret) values (p_account, p_secret)
  on conflict (account_id) do update set secret = excluded.secret, updated_at = now();
end $$;

create or replace function public.mail_get_secret(p_account uuid)
returns text language sql stable security definer set search_path = '' as $$
  select c.secret from private.mail_credentials c
  join public.mail_accounts a on a.id = c.account_id
  where c.account_id = p_account and a.user_id = auth.uid();
$$;

revoke all on function public.mail_save_secret(uuid, text) from public, anon;
revoke all on function public.mail_get_secret(uuid) from public, anon;
grant execute on function public.mail_save_secret(uuid, text) to authenticated;
grant execute on function public.mail_get_secret(uuid) to authenticated;
