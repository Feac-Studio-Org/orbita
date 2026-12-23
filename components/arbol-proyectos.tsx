'use client';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import { Icon } from './icons';
import { MenuMas, NombreCarpeta, useCarpetas, type EspacioOrden } from './usar-carpetas';

export type NavProject = { id: string; key: string; name: string; color: string; logo?: string | null; folder_id: string | null };

/** Proyectos de un espacio en la barra lateral: carpetas, orden a mano y opciones. `menu` es el lugar, junto al nombre del espacio, donde va su botón. */
export function ArbolProyectos({ espacio, path, cerradas, alternar, mostrar, menu }: {
  espacio: EspacioOrden<NavProject>; path: string; cerradas: Record<string, boolean>; alternar: (carpeta: string, abierta: boolean) => void; mostrar: () => void; menu: HTMLElement | null;
}) {
  const t = useCarpetas(espacio, { mostrar, abrir: (id) => { if (cerradas[id]) alternar(id, true); } });
  const puede = espacio.puedeOrdenar;
  const suelto = t.orden.find((g) => g.carpeta === null)!;
  const aqui = (key: string) => path === `/p/${key}` || path.startsWith(`/p/${key}/`);

  const fila = (id: string) => {
    const p = espacio.projects.find((x) => x.id === id);
    return p && (
      <div key={id} className="fila-nav" {...t.pieza('proyecto', id)}>
        <Link href={`/p/${p.key}`} className="nav-item" draggable={false} aria-current={aqui(p.key) ? 'page' : undefined}>
          {p.logo ? <img className="nav-logo" src={p.logo} alt="" draggable={false} /> : <span className="dot" style={{ background: p.color }} />}
          <span className="nl">{p.name}</span>
          <span className="key">{p.key}</span>
        </Link>
        {puede && <MenuMas que={p.name} opciones={() => t.menuProyecto(id)} />}
      </div>
    );
  };

  return (
    <>
      {puede && menu && createPortal(<MenuMas que={espacio.name} opciones={t.menuEspacio} />, menu)}
      <div className="arbol" {...t.propsRaiz}>
        {t.orden.filter((g) => g.carpeta).map((g) => {
          const id = g.carpeta!, abierta = !cerradas[id];
          return (
            <div key={id} className="carpeta" data-grupo={id}>
              {t.editando?.id === id ? <NombreCarpeta inicial={t.nombre(id)} guardar={t.acciones.guardarNombre} cancelar={() => t.setEditando(null)} /> : (
                <div className="fila-nav" data-cab="" {...t.pieza('carpeta', id)}>
                  <button type="button" className="nav-item" aria-expanded={abierta} data-dentro={!abierta && g.proyectos.some((x) => aqui(espacio.projects.find((p) => p.id === x)?.key ?? '')) ? '' : undefined} onClick={() => alternar(id, !abierta)}>
                    <Icon name="folder" /><span className="nl">{t.nombre(id)}</span><span className="key num">{g.proyectos.length}</span>
                  </button>
                  {puede && <MenuMas que={`la carpeta ${t.nombre(id)}`} opciones={() => t.menuCarpeta(id)} />}
                </div>
              )}
              {abierta && g.proyectos.length > 0 && <div className="carpeta-dentro">{g.proyectos.map(fila)}</div>}
            </div>
          );
        })}
        {t.editando && !t.editando.id && <NombreCarpeta inicial="" guardar={t.acciones.guardarNombre} cancelar={() => t.setEditando(null)} />}
        <div className="sueltos" data-grupo="">
          {suelto.proyectos.map(fila)}
          {!suelto.proyectos.length && t.llevando?.tipo === 'proyecto' && <span className="suelta-aqui">Fuera de carpetas</span>}
        </div>
      </div>
      {t.avisos}
    </>
  );
}
