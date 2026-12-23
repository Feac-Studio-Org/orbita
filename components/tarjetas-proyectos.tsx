'use client';
import Link from 'next/link';
import { Icon } from './icons';
import { ProjectMark } from './project-mark';
import { MenuMas, NombreCarpeta, useCarpetas, type EspacioOrden } from './usar-carpetas';

export type TarjetaProyecto = { id: string; key: string; name: string; description: string; color: string; status_label: string; logo_url: string | null; folder_id: string | null; pct: number; total: number };

/** Los proyectos de un espacio en tarjetas, con sus carpetas. */
export function TarjetasProyectos({ espacio }: { espacio: EspacioOrden<TarjetaProyecto> }) {
  const t = useCarpetas(espacio, { rejilla: true });
  const puede = espacio.puedeOrdenar;
  const suelto = t.orden.find((g) => g.carpeta === null)!;
  const hay = t.orden.length > 1;

  const tarjeta = (id: string) => {
    const p = espacio.projects.find((x) => x.id === id);
    return p && (
      <div key={id} className="proj-caja" {...t.pieza('proyecto', id)}>
        <Link href={`/p/${p.key}`} className="proj" draggable={false}>
          <div className="proj-top">
            <ProjectMark p={p} size={34} />
            <div style={{ minWidth: 0 }}><b>{p.name}</b><span>{p.description}</span></div>
          </div>
          <span className="tag v" style={{ alignSelf: 'flex-start' }}>{p.status_label}</span>
          <div className="bar"><i style={{ width: Math.max(p.pct, 3) + '%', background: p.color }} /></div>
          <div className="proj-foot"><span className="num">{p.pct}% hecho</span><span className="num">{p.total} tareas</span></div>
        </Link>
        {puede && <MenuMas que={p.name} opciones={() => t.menuProyecto(id)} />}
      </div>
    );
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{espacio.name}</h2>
        {puede && <div className="orden-botones">
          <button type="button" className="link" onClick={() => t.setEditando({ id: null, name: '' })}>Nueva carpeta</button>
          {espacio.projects.length > 1 && <button type="button" className="link" onClick={() => t.acciones.alfabetico()}>Ordenar de la A a la Z</button>}
        </div>}
      </div>
      {t.avisos}
      <div className="arbol tarjetas" {...t.propsRaiz}>
        {t.orden.filter((g) => g.carpeta).map((g) => {
          const id = g.carpeta!;
          return (
            <div key={id} className="carpeta" data-grupo={id}>
              {t.editando?.id === id ? <NombreCarpeta inicial={t.nombre(id)} guardar={t.acciones.guardarNombre} cancelar={() => t.setEditando(null)} /> : (
                <div className="carpeta-cab" data-cab="" {...t.pieza('carpeta', id)}>
                  <Icon name="folder" /><h3>{t.nombre(id)}</h3>{g.proyectos.length > 0 && <span className="note num">{g.proyectos.length === 1 ? '1 proyecto' : `${g.proyectos.length} proyectos`}</span>}
                  {puede && <MenuMas que={`la carpeta ${t.nombre(id)}`} opciones={() => t.menuCarpeta(id)} />}
                </div>
              )}
              {g.proyectos.length ? <div className="projects">{g.proyectos.map(tarjeta)}</div> : <span className="suelta-aqui">Carpeta vacía{puede ? '. Arrastra un proyecto hasta aquí.' : '.'}</span>}
            </div>
          );
        })}
        {t.editando && !t.editando.id && <NombreCarpeta inicial="" guardar={t.acciones.guardarNombre} cancelar={() => t.setEditando(null)} />}
        <div className="sueltos" data-grupo="">
          {hay && suelto.proyectos.length > 0 && <div className="carpeta-cab"><h3>Fuera de carpetas</h3></div>}
          {suelto.proyectos.length ? <div className="projects">{suelto.proyectos.map(tarjeta)}</div> : t.llevando?.tipo === 'proyecto' && <span className="suelta-aqui">Fuera de carpetas</span>}
        </div>
      </div>
    </section>
  );
}
