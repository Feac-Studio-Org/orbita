import { cache } from 'react';
import { agrupar, type Carpeta } from './orden';
import { requireUser } from './supabase/server';

/** Herramientas que cada persona activa. Tareas, hábitos y proyectos son independientes del tipo de perfil. */
export type Modules = { tasks: boolean; habits: boolean; projects: boolean; notes: boolean; goals: boolean; review: boolean; messages: boolean; finance: boolean; assistant: boolean; calendar: boolean; bases: boolean; mail: boolean };
export type Features = { sprints?: boolean; epics?: boolean; docs?: boolean };
export type Space = {
  id: string; name: string; kind: 'personal' | 'team' | 'habits'; description: string;
  modules: { portfolio?: boolean; finance?: boolean; members?: boolean };
  role: 'owner' | 'partner' | 'member' | 'guest';
  /** Carpetas del espacio, en orden. Los proyectos ya vienen en el orden en que se ven: primero los de cada carpeta y luego los sueltos. */
  folders: Carpeta[];
  projects: Project[];
};
export type Project = {
  id: string; key: string; name: string; description: string; color: string; status_label: string;
  repo: string; repo_url: string; space_id: string; position: number; finance_separate: boolean; logo_url: string | null; features: Features; folder_id: string | null;
};
export type Issue = {
  id: string; key: string; number: number; type: string; title: string; description: string; status: string; priority: string;
  due_date: string | null; epic_id: string | null; sprint_id: string | null; project_id: string; position: number;
};

/** Perfil, espacios y proyectos visibles. Se usa en la barra lateral y en casi todas las páginas. */
export const getContext = cache(async () => {
  const { supabase, user } = await requireUser();
  const [{ data: profile }, { data: members }, { data: projects }, { data: folders }] = await Promise.all([
    supabase.from('profiles').select('id, full_name, timezone, modules, preferences, avatar_url').eq('id', user.id).single(),
    supabase.from('space_members').select('role, position, spaces (id, name, kind, description, modules, created_at)').eq('user_id', user.id),
    supabase.from('projects').select('id, key, name, description, color, status_label, repo, repo_url, space_id, position, finance_separate, logo_url, features, folder_id').is('archived_at', null).order('position').order('name'),
    supabase.from('project_folders').select('id, space_id, name').order('position').order('name'),
  ]);
  const spaces: Space[] = (members ?? [])
    .map((m: any) => {
      const suyos = (projects ?? []).filter((p) => p.space_id === m.spaces.id);
      const carpetas = (folders ?? []).filter((f) => f.space_id === m.spaces.id).map((f) => ({ id: f.id, name: f.name }));
      return { ...m.spaces, role: m.role, folders: carpetas, projects: agrupar(carpetas, suyos).flatMap((g) => g.proyectos.map((id) => suyos.find((p) => p.id === id)!)) };
    })
    .sort((a: any, b: any) => (a.kind === 'personal' ? -1 : b.kind === 'personal' ? 1 : a.created_at.localeCompare(b.created_at)));
  const modules: Modules = { tasks: true, habits: true, projects: false, notes: true, goals: true, review: true, messages: true, finance: false, assistant: false, calendar: true, bases: false, mail: false, ...(profile?.modules ?? {}) };
  // Quien ya está en un equipo ve sus proyectos aunque no haya activado la herramienta.
  if (spaces.some((s) => s.kind === 'team')) modules.projects = modules.projects || spaces.some((s) => s.kind === 'team' && s.projects.length > 0);
  return { supabase, user, profile, spaces, projects: spaces.flatMap((s) => s.projects), modules };
});

export function spaceOf(spaces: Space[], id: string) {
  return spaces.find((s) => s.id === id);
}
