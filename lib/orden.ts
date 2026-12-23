/** Orden de los proyectos dentro de un espacio. Funciones puras: las usan el servidor, la barra lateral y la página de proyectos. */
export type Carpeta = { id: string; name: string };
/** Una carpeta con sus proyectos. El último grupo, con `carpeta: null`, son los proyectos sueltos del espacio. */
export type Grupo = { carpeta: string | null; proyectos: string[] };

export function agrupar(carpetas: Carpeta[], proyectos: { id: string; folder_id: string | null }[]): Grupo[] {
  const conocidas = new Set(carpetas.map((c) => c.id));
  return [
    ...carpetas.map((c) => ({ carpeta: c.id as string | null, proyectos: proyectos.filter((p) => p.folder_id === c.id).map((p) => p.id) })),
    { carpeta: null, proyectos: proyectos.filter((p) => !p.folder_id || !conocidas.has(p.folder_id)).map((p) => p.id) },
  ];
}

export const carpetaDe = (orden: Grupo[], proyecto: string) => orden.find((g) => g.proyectos.includes(proyecto))?.carpeta ?? null;

export const iguales = (a: Grupo[], b: Grupo[]) => JSON.stringify(a) === JSON.stringify(b);

/** Lleva un proyecto a un lugar. `indice` se cuenta con el proyecto todavía en su sitio, como se ve en pantalla. */
export function moverProyecto(orden: Grupo[], proyecto: string, carpeta: string | null, indice: number): Grupo[] {
  return orden.map((g) => {
    const antes = g.proyectos.indexOf(proyecto);
    const lista = g.proyectos.filter((p) => p !== proyecto);
    if (g.carpeta === carpeta) lista.splice(antes >= 0 && antes < indice ? indice - 1 : indice, 0, proyecto);
    return { ...g, proyectos: lista };
  });
}

export function moverCarpeta(orden: Grupo[], carpeta: string, indice: number): Grupo[] {
  const antes = orden.findIndex((g) => g.carpeta === carpeta);
  if (antes < 0) return orden;
  const lista = orden.filter((g) => g.carpeta !== carpeta && g.carpeta !== null);
  lista.splice(antes < indice ? indice - 1 : indice, 0, orden[antes]);
  return [...lista, ...orden.filter((g) => g.carpeta === null)];
}

/** Un paso arriba (-1) o abajo (1). Al llegar al borde de una carpeta, el proyecto pasa a la siguiente. */
export function paso(orden: Grupo[], tipo: 'proyecto' | 'carpeta', id: string, dir: 1 | -1): Grupo[] {
  if (tipo === 'carpeta') {
    const i = orden.findIndex((g) => g.carpeta === id);
    const total = orden.filter((g) => g.carpeta !== null).length;
    return i + dir < 0 || i + dir >= total ? orden : moverCarpeta(orden, id, dir > 0 ? i + 2 : i - 1);
  }
  const g = orden.findIndex((x) => x.proyectos.includes(id));
  if (g < 0) return orden;
  const i = orden[g].proyectos.indexOf(id);
  if (i + dir >= 0 && i + dir < orden[g].proyectos.length) return moverProyecto(orden, id, orden[g].carpeta, dir > 0 ? i + 2 : i - 1);
  const otro = orden[g + dir];
  return otro ? moverProyecto(orden, id, otro.carpeta, dir > 0 ? 0 : otro.proyectos.length) : orden;
}

/** De la A a la Z: una sola carpeta (o los sueltos, con null), o todo el espacio si no se dice cuál. */
export function alfabetico(orden: Grupo[], nombre: (id: string) => string, solo?: string | null): Grupo[] {
  const az = (a: string, b: string) => nombre(a).localeCompare(nombre(b), 'es', { sensitivity: 'base', numeric: true });
  const grupos = orden.map((g) => (solo === undefined || g.carpeta === solo ? { ...g, proyectos: [...g.proyectos].sort(az) } : g));
  if (solo !== undefined) return grupos;
  return [...grupos.filter((g) => g.carpeta !== null).sort((a, b) => az(a.carpeta!, b.carpeta!)), ...grupos.filter((g) => g.carpeta === null)];
}
