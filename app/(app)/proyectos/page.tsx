import Link from 'next/link';
import { getContext } from '@/lib/data';
import { TarjetasProyectos } from '@/components/tarjetas-proyectos';
import { Empty, ViewHead } from '@/components/bits';

export const metadata = { title: 'Proyectos' };

export default async function Projects() {
  const { supabase, spaces } = await getContext();
  const withProjects = spaces.filter((s) => s.projects.length || s.folders.length);
  const { data: counts } = await supabase.from('issues').select('project_id, status');
  const prog = (id: string) => {
    const all = (counts ?? []).filter((c) => c.project_id === id);
    return { total: all.length, pct: all.length ? Math.round((all.filter((c) => c.status === 'done').length / all.length) * 100) : 0 };
  };
  const ordena = withProjects.some((s) => s.role === 'owner' || s.role === 'partner');
  return (
    <>
      <ViewHead label="Tu trabajo" title="Proyectos" text={ordena ? 'Cada proyecto dentro de su espacio. Mantén presionado uno y arrástralo para cambiarlo de lugar o de carpeta.' : 'Cada proyecto dentro de su espacio.'} />
      {withProjects.length ? withProjects.map((s) => (
        <TarjetasProyectos key={s.id} espacio={{
          id: s.id, name: s.name, folders: s.folders, puedeOrdenar: s.role === 'owner' || s.role === 'partner',
          projects: s.projects.map((p) => ({ id: p.id, key: p.key, name: p.name, description: p.description, color: p.color, status_label: p.status_label, logo_url: p.logo_url, folder_id: p.folder_id, ...prog(p.id) })),
        }} />
      )) : <Empty action={<Link className="pill" href="/nuevo/espacio">Crear un espacio</Link>}>Todavía no tienes proyectos.</Empty>}
    </>
  );
}
