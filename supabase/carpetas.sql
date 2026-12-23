-- Carpetas de proyectos dentro de cada espacio, y orden a mano.
-- El orden es del espacio: lo cambian dueños y socios, y lo ven igual todas las personas que entran.

create table public.project_folders (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (id, space_id)
);
create index project_folders_space_id_idx on public.project_folders (space_id);

-- La carpeta tiene que ser del mismo espacio que el proyecto. Al quitarla, sus proyectos quedan sueltos en el espacio.
alter table public.projects add column folder_id uuid;
alter table public.projects add constraint projects_folder_fkey
  foreign key (folder_id, space_id) references public.project_folders (id, space_id) on delete set null (folder_id);
create index projects_folder_id_idx on public.projects (folder_id, space_id);

alter table public.project_folders enable row level security;
revoke all on public.project_folders from anon;
grant select, insert, update, delete on public.project_folders to authenticated;

-- Quien solo ve algunos proyectos ve solo las carpetas donde están (la consulta a projects ya pasa por sus permisos).
create policy "ver carpetas con proyectos visibles" on public.project_folders for select to authenticated
  using (private.sees_all(space_id) or exists (select 1 from public.projects p where p.folder_id = project_folders.id));
create policy "dueños y socios crean carpetas" on public.project_folders for insert to authenticated
  with check (private.sees_all(space_id));
create policy "dueños y socios editan carpetas" on public.project_folders for update to authenticated
  using (private.sees_all(space_id)) with check (private.sees_all(space_id));
create policy "dueños y socios quitan carpetas" on public.project_folders for delete to authenticated
  using (private.sees_all(space_id));

-- Guarda de una vez el orden de un espacio: [{"carpeta": id o null, "proyectos": [id, ...]}, ...].
-- La numeración corre de arriba abajo por todo el espacio, así las versiones que solo leen "position" ven el mismo orden.
create or replace function public.ordenar_proyectos(p_space uuid, p_orden jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if not private.sees_all(p_space) then
    raise exception 'Solo los dueños y socios del espacio pueden ordenar sus proyectos.' using errcode = '42501';
  end if;
  update public.project_folders f set position = x.n
  from (select (g ->> 'carpeta')::uuid as id, ord::int as n
        from jsonb_array_elements(p_orden) with ordinality as t (g, ord) where g ->> 'carpeta' is not null) x
  where f.id = x.id and f.space_id = p_space and f.position is distinct from x.n;
  update public.projects p set position = x.n, folder_id = x.carpeta
  from (select pr.id::uuid as id, (g ->> 'carpeta')::uuid as carpeta, (row_number() over (order by t.ord, pr.o))::int as n
        from jsonb_array_elements(p_orden) with ordinality as t (g, ord),
             jsonb_array_elements_text(g -> 'proyectos') with ordinality as pr (id, o)) x
  where p.id = x.id and p.space_id = p_space and (p.position, p.folder_id) is distinct from (x.n, x.carpeta);
end $$;
revoke all on function public.ordenar_proyectos(uuid, jsonb) from public, anon;
grant execute on function public.ordenar_proyectos(uuid, jsonb) to authenticated;

-- El asistente también sabe en qué carpeta está cada proyecto.
create or replace function public.mcp_contexto(p_token text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare uid uuid := private.token_user(p_token);
begin
  return jsonb_build_object(
    'perfil', (select jsonb_build_object('nombre', full_name, 'zona', timezone) from public.profiles where id = uid),
    'espacios', (select coalesce(jsonb_agg(jsonb_build_object('espacio', s.name, 'rol', m.role,
        'proyectos', (select coalesce(jsonb_agg(jsonb_build_object('clave', p.key, 'nombre', p.name, 'estado', p.status_label)
                          || case when f.id is null then '{}'::jsonb else jsonb_build_object('carpeta', f.name) end
                          order by f.position nulls last, f.name, p.position), '[]')
                      from public.projects p left join public.project_folders f on f.id = p.folder_id
                      where p.space_id = s.id and private.user_can_see(uid, p.id)))), '[]')
      from public.space_members m join public.spaces s on s.id = m.space_id
      left join public.assistant_space_access a on a.user_id = uid and a.space_id = s.id
      where m.user_id = uid and coalesce(a.allowed, true))
  );
end $$;
