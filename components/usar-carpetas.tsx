'use client';
import Link from 'next/link';
import { useEffect, useLayoutEffect, useOptimistic, useRef, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { crearCarpeta, guardarOrden, quitarCarpeta, renombrarCarpeta } from '@/lib/carpetas';
import { agrupar, alfabetico, carpetaDe, iguales, moverCarpeta, moverProyecto, paso, type Carpeta, type Grupo } from '@/lib/orden';
import { Icon } from './icons';

export type EspacioOrden<P> = { id: string; name: string; folders: Carpeta[]; projects: P[]; puedeOrdenar: boolean };
type Tipo = 'proyecto' | 'carpeta';
type Destino = { carpeta: string | null; indice: number };
type Edicion = { id: string | null; name: string; proyecto?: string };

const ESPERA_DEDO = 320; // ms con el dedo quieto antes de levantar el proyecto

/**
 * Carpetas y orden de un espacio, con el cambio a la vista antes de que responda el servidor.
 * El arrastre va con eventos de puntero (no con el de HTML) para que funcione igual con el dedo y en la app de computador.
 * Marcas en el HTML: data-grupo (id de carpeta o vacío), data-cab (encabezado de carpeta), data-proyecto y data-carpeta (lo que se arrastra).
 */
export function useCarpetas<P extends { id: string; name: string; folder_id: string | null }>(espacio: EspacioOrden<P>, op: { rejilla?: boolean; abrir?: (carpeta: string) => void; mostrar?: () => void } = {}) {
  const raiz = useRef<HTMLDivElement>(null);
  const [, start] = useTransition();
  const [{ carpetas, orden }, poner] = useOptimistic({ carpetas: espacio.folders, orden: agrupar(espacio.folders, espacio.projects) });
  const [error, setError] = useState('');
  const [deshacer, setDeshacer] = useState<Grupo[] | null>(null);
  const [editando, setEditando] = useState<Edicion | null>(null);
  const [llevando, setLlevando] = useState<{ tipo: Tipo; id: string } | null>(null);
  const enfocar = useRef('');
  const puede = espacio.puedeOrdenar;
  const nombre = (id: string) => carpetas.find((c) => c.id === id)?.name ?? espacio.projects.find((p) => p.id === id)?.name ?? '';

  function cambiar(nuevo: { carpetas?: Carpeta[]; orden?: Grupo[] }, guardar: () => Promise<{ error: string }>, volver: Grupo[] | null = null) {
    setError('');
    setDeshacer(volver);
    start(async () => {
      poner({ carpetas: nuevo.carpetas ?? carpetas, orden: nuevo.orden ?? orden });
      const r = await guardar().catch(() => ({ error: 'No se pudo guardar. Revisa tu conexión.' }));
      if (r.error) { setError(r.error); setDeshacer(null); }
    });
  }
  const ordenar = (nuevo: Grupo[], volver: Grupo[] | null = null) => { if (!iguales(nuevo, orden)) cambiar({ orden: nuevo }, () => guardarOrden(espacio.id, nuevo), volver); };

  const acciones = {
    mover: (proyecto: string, carpeta: string | null) => {
      ordenar(moverProyecto(orden, proyecto, carpeta, orden.find((g) => g.carpeta === carpeta)?.proyectos.length ?? 0));
      if (carpeta) op.abrir?.(carpeta);
    },
    paso: (tipo: Tipo, id: string, dir: 1 | -1) => ordenar(paso(orden, tipo, id, dir)),
    alfabetico: (solo?: string | null) => ordenar(alfabetico(orden, nombre, solo), orden),
    deshacer: () => { if (deshacer) ordenar(deshacer); },
    quitar: (id: string) => {
      const suyos = orden.find((g) => g.carpeta === id)?.proyectos ?? [];
      cambiar({
        carpetas: carpetas.filter((c) => c.id !== id),
        orden: orden.filter((g) => g.carpeta !== id).map((g) => (g.carpeta === null ? { ...g, proyectos: [...suyos, ...g.proyectos] } : g)),
      }, () => quitarCarpeta(id));
    },
    guardarNombre: (texto: string) => {
      const e = editando, name = texto.trim().replace(/\s+/g, ' ');
      setEditando(null);
      if (!e || !name || name === e.name) return;
      if (e.id) return cambiar({ carpetas: carpetas.map((c) => (c.id === e.id ? { ...c, name } : c)) }, () => renombrarCarpeta(e.id!, name));
      const id = crypto.randomUUID();
      const nuevo: Grupo[] = [...orden.filter((g) => g.carpeta !== null), { carpeta: id, proyectos: e.proyecto ? [e.proyecto] : [] }, ...orden.filter((g) => g.carpeta === null)]
        .map((g) => (g.carpeta === id ? g : { ...g, proyectos: g.proyectos.filter((p) => p !== e.proyecto) }));
      cambiar({ carpetas: [...carpetas, { id, name }], orden: nuevo }, () => crearCarpeta(espacio.id, id, name, nuevo));
    },
  };

  useEffect(() => {
    if (!deshacer) return;
    const t = setTimeout(() => setDeshacer(null), 15000);
    return () => clearTimeout(t);
  }, [deshacer]);

  // Tras mover con el teclado, el foco sigue en lo que se movió.
  useLayoutEffect(() => {
    if (!enfocar.current) return;
    raiz.current?.querySelector<HTMLElement>(`[data-mueve="${enfocar.current}"] :is(a, button)`)?.focus();
    enfocar.current = '';
  }, [orden]);

  /* ---------- Arrastrar ---------- */
  const gesto = useRef({ activo: false, recien: false, dedo: false, soltar: () => {} });
  const ultimo = useRef({ ordenar, orden, abrir: op.abrir });
  ultimo.current = { ordenar, orden, abrir: op.abrir };

  useEffect(() => {
    const el = raiz.current;
    if (!el || !puede) return;
    // Con el proyecto ya en el dedo, la lista no se desplaza ni se abre el menú del enlace.
    const quieto = (e: Event) => { if (gesto.current.activo && e.cancelable) e.preventDefault(); };
    const menu = (e: Event) => { if (gesto.current.dedo) e.preventDefault(); };
    el.addEventListener('touchmove', quieto, { passive: false });
    el.addEventListener('contextmenu', menu);
    return () => { el.removeEventListener('touchmove', quieto); el.removeEventListener('contextmenu', menu); gesto.current.soltar(); };
  }, [puede]);

  function tomar(e: React.PointerEvent) {
    const de = e.target as HTMLElement;
    const pieza = de.closest<HTMLElement>('[data-mueve]');
    const g = gesto.current;
    if (!puede || !pieza || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || g.activo || !e.isPrimary || de.closest('[data-quieto], input')) return;
    g.soltar();
    const caja = raiz.current!;
    const id = pieza.dataset.mueve!, tipo: Tipo = pieza.dataset.carpeta === undefined ? 'proyecto' : 'carpeta';
    const dedo = e.pointerType !== 'mouse', x0 = e.clientX, y0 = e.clientY, puntero = e.pointerId;
    let x = x0, y = y0, cuadro = 0, fantasma: HTMLDivElement | null = null, linea: HTMLDivElement | null = null, resaltado: Element | null = null;
    let sube: HTMLElement | null = caja;
    while (sube && !(sube.scrollHeight > sube.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(sube).overflowY))) sube = sube.parentElement;
    const lienzo = sube ?? document.scrollingElement!;

    function buscar(): { destino: Destino; raya?: [number, number, number, number]; marca?: Element | null } | null {
      const m = caja.getBoundingClientRect();
      if (x < m.left - 40 || x > m.right + 40 || y < m.top - 40 || y > m.bottom + 40) return null;
      const grupos = [...caja.querySelectorAll<HTMLElement>('[data-grupo]')].map((el) => ({ el, id: el.dataset.grupo || null, r: el.getBoundingClientRect() }));
      if (tipo === 'carpeta') {
        const cs = grupos.filter((c) => c.id);
        const i = cs.filter((c) => (c.r.top + c.r.bottom) / 2 < y).length;
        const r = (cs[i] ?? cs[cs.length - 1]).r;
        return { destino: { carpeta: null, indice: i }, raya: [r.left, (i < cs.length ? r.top : r.bottom) - 1, r.width, 2] };
      }
      const lejos = (r: DOMRect) => Math.max(r.top - y, y - r.bottom, 0);
      const c = grupos.reduce((a, b) => (lejos(b.r) < lejos(a.r) ? b : a));
      const cab = c.el.querySelector('[data-cab]');
      const items = [...c.el.querySelectorAll('[data-proyecto]')].map((el) => el.getBoundingClientRect());
      const total = ultimo.current.orden.find((q) => q.carpeta === c.id)?.proyectos.length ?? 0;
      if (!items.length || (cab && y < cab.getBoundingClientRect().bottom - 3)) return { destino: { carpeta: c.id, indice: total }, marca: c.el };
      const i = op.rejilla
        ? (() => { const k = items.findIndex((r) => y < r.top || (y <= r.bottom && x < (r.left + r.right) / 2)); return k < 0 ? items.length : k; })()
        : items.filter((r) => (r.top + r.bottom) / 2 < y).length;
      const r = items[i] ?? items[items.length - 1];
      return { destino: { carpeta: c.id, indice: i }, raya: op.rejilla ? [(i < items.length ? r.left - 7 : r.right + 5), r.top, 2, r.height] : [r.left, (i < items.length ? r.top : r.bottom) - 1, r.width, 2] };
    }
    function pintar() {
      const alto = lienzo === document.scrollingElement ? { top: 0, bottom: innerHeight } : lienzo.getBoundingClientRect();
      const borde = 48, corre = y < alto.top + borde ? y - alto.top - borde : y > alto.bottom - borde ? y - alto.bottom + borde : 0;
      if (corre) lienzo.scrollTop += Math.max(-14, Math.min(14, corre / 3));
      const b = buscar();
      if (resaltado !== (b?.marca ?? null)) { resaltado?.removeAttribute('data-aqui'); resaltado = b?.marca ?? null; resaltado?.setAttribute('data-aqui', ''); }
      linea!.style.display = b?.raya ? 'block' : 'none';
      if (b?.raya) { const [l, t, w, h] = b.raya; Object.assign(linea!.style, { transform: `translate(${l}px, ${t}px)`, width: w + 'px', height: h + 'px' }); }
      fantasma!.toggleAttribute('data-fuera', !b);
      fantasma!.style.transform = `translate(${Math.min(x + 14, innerWidth - fantasma!.offsetWidth - 8)}px, ${y + 10}px)`;
      cuadro = requestAnimationFrame(pintar);
    }
    function levantar() {
      g.activo = true;
      setLlevando({ tipo, id });
      document.documentElement.classList.add('llevando');
      fantasma = document.createElement('div');
      fantasma.className = 'lleva-fantasma';
      fantasma.append(Object.assign(document.createElement('b'), { textContent: pieza!.dataset.nombre ?? '' }), Object.assign(document.createElement('span'), { textContent: `Solo se mueve dentro de ${espacio.name}` }));
      linea = document.createElement('div');
      linea.className = 'lleva-linea';
      document.body.append(linea, fantasma);
      if (dedo) navigator.vibrate?.(12);
      pintar();
    }
    const reloj = dedo ? setTimeout(levantar, ESPERA_DEDO) : undefined;
    const mover = (ev: PointerEvent) => {
      if (ev.pointerId !== puntero) return;
      x = ev.clientX; y = ev.clientY;
      if (g.activo) return ev.preventDefault();
      const lejos = Math.hypot(x - x0, y - y0);
      if (dedo) { if (lejos > 9) terminar(false); } // está desplazando la lista
      else if (lejos > 5) levantar();
    };
    const terminar = (vale: boolean) => {
      clearTimeout(reloj);
      cancelAnimationFrame(cuadro);
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', arriba);
      window.removeEventListener('pointercancel', cancelar);
      window.removeEventListener('blur', cancelar);
      window.removeEventListener('keydown', tecla, true);
      const estaba = g.activo;
      g.activo = false; g.dedo = false; g.soltar = () => {};
      if (!estaba) return;
      const fin = vale ? buscar()?.destino : undefined;
      fantasma?.remove(); linea?.remove(); resaltado?.removeAttribute('data-aqui');
      document.documentElement.classList.remove('llevando');
      setLlevando(null);
      g.recien = true; setTimeout(() => { g.recien = false; }, 60); // el clic que sigue al soltar no abre el proyecto
      if (!fin) return;
      const { orden: o, ordenar: guarda, abrir } = ultimo.current;
      guarda(tipo === 'carpeta' ? moverCarpeta(o, id, fin.indice) : moverProyecto(o, id, fin.carpeta, fin.indice));
      if (tipo === 'proyecto' && fin.carpeta) abrir?.(fin.carpeta);
    };
    const arriba = (ev: PointerEvent) => { if (ev.pointerId === puntero) { x = ev.clientX; y = ev.clientY; terminar(true); } };
    const cancelar = () => terminar(false);
    const tecla = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && g.activo) { ev.preventDefault(); ev.stopPropagation(); terminar(false); } };
    g.soltar = cancelar; g.dedo = dedo;
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', arriba);
    window.addEventListener('pointercancel', cancelar);
    window.addEventListener('blur', cancelar);
    window.addEventListener('keydown', tecla, true);
  }

  const propsRaiz = {
    ref: raiz,
    onPointerDown: tomar,
    onDragStart: (e: React.DragEvent) => { if (puede) e.preventDefault(); },
    onClickCapture: (e: React.MouseEvent) => { if (gesto.current.recien) { e.preventDefault(); e.stopPropagation(); } },
    onKeyDown: (e: React.KeyboardEvent) => {
      const pieza = (e.target as HTMLElement).closest<HTMLElement>('[data-mueve]');
      if (!puede || !pieza || !e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || (e.target as HTMLElement).matches('input')) return;
      e.preventDefault();
      enfocar.current = pieza.dataset.mueve!;
      acciones.paso(pieza.dataset.carpeta === undefined ? 'proyecto' : 'carpeta', pieza.dataset.mueve!, e.key === 'ArrowUp' ? -1 : 1);
    },
  };
  /** Marcas de lo que se puede arrastrar. */
  const pieza = (tipo: Tipo, id: string) => ({
    'data-mueve': id, 'data-nombre': nombre(id), 'data-llevado': llevando?.id === id ? '' : undefined, 'data-ordenable': puede ? '' : undefined,
    ...(tipo === 'carpeta' ? { 'data-carpeta': '' } : { 'data-proyecto': '' }),
  });

  const menuProyecto = (id: string): Opcion[] => {
    const en = carpetaDe(orden, id);
    return [
      { texto: 'Subir', hacer: () => acciones.paso('proyecto', id, -1), apagado: iguales(paso(orden, 'proyecto', id, -1), orden) },
      { texto: 'Bajar', hacer: () => acciones.paso('proyecto', id, 1), apagado: iguales(paso(orden, 'proyecto', id, 1), orden) },
      { titulo: 'Mover a' },
      ...carpetas.filter((c) => c.id !== en).map((c) => ({ texto: c.name, icono: 'folder' as const, hacer: () => acciones.mover(id, c.id) })),
      ...(en ? [{ texto: 'Fuera de carpetas', icono: 'out' as const, hacer: () => acciones.mover(id, null) }] : []),
      { texto: 'Una carpeta nueva', icono: 'plus' as const, hacer: () => setEditando({ id: null, name: '', proyecto: id }) },
    ];
  };
  const menuCarpeta = (id: string): Opcion[] => {
    const n = orden.find((g) => g.carpeta === id)?.proyectos.length ?? 0;
    return [
      { texto: 'Nuevo proyecto aquí', ir: `/nuevo/proyecto?espacio=${espacio.id}&carpeta=${id}` },
      { texto: 'Cambiar nombre', hacer: () => setEditando({ id, name: nombre(id) }) },
      { texto: 'Ordenar de la A a la Z', hacer: () => acciones.alfabetico(id), apagado: n < 2 },
      { texto: 'Subir', hacer: () => acciones.paso('carpeta', id, -1), apagado: iguales(paso(orden, 'carpeta', id, -1), orden) },
      { texto: 'Bajar', hacer: () => acciones.paso('carpeta', id, 1), apagado: iguales(paso(orden, 'carpeta', id, 1), orden) },
      { texto: 'Quitar carpeta', confirma: n ? `Quitarla: ${n === 1 ? 'su proyecto queda suelto' : `sus ${n} proyectos quedan sueltos`}` : undefined, hacer: () => acciones.quitar(id), peligro: true },
    ];
  };
  const menuEspacio = (): Opcion[] => [
    { texto: 'Nueva carpeta', hacer: () => { op.mostrar?.(); setEditando({ id: null, name: '' }); } },
    { texto: 'Ordenar de la A a la Z', hacer: () => acciones.alfabetico(), apagado: espacio.projects.length < 2 },
  ];

  const avisos = (
    <>
      {error && <p className="err orden-aviso" role="alert">{error}</p>}
      {deshacer && !error && <p className="orden-aviso" role="status">Ordenado de la A a la Z.<button type="button" className="link" onClick={acciones.deshacer}>Deshacer</button></p>}
    </>
  );
  return { carpetas, orden, propsRaiz, pieza, editando, setEditando, acciones, menuProyecto, menuCarpeta, menuEspacio, avisos, llevando, nombre };
}

/* ---------- Nombre de carpeta, en el mismo lugar ---------- */
export function NombreCarpeta({ inicial, guardar, cancelar }: { inicial: string; guardar: (n: string) => void; cancelar: () => void }) {
  const [v, setV] = useState(inicial);
  const listo = useRef(false);
  const cerrar = (f: () => void) => { if (!listo.current) { listo.current = true; f(); } };
  return (
    <form className="carpeta-nombre" data-quieto="" onSubmit={(e) => { e.preventDefault(); cerrar(() => guardar(v)); }}>
      <Icon name="folder" />
      <input className="inp" autoFocus maxLength={60} value={v} placeholder="Nombre de la carpeta" aria-label="Nombre de la carpeta" onChange={(e) => setV(e.target.value)} onFocus={(e) => e.target.select()}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); cerrar(cancelar); } }} onBlur={() => cerrar(() => (v.trim() ? guardar(v) : cancelar()))} />
    </form>
  );
}

/* ---------- Menú de opciones ---------- */
export type Opcion = { titulo: string } | { texto: string; hacer?: () => void; ir?: string; icono?: 'folder' | 'out' | 'plus'; apagado?: boolean; peligro?: boolean; confirma?: string };

export function MenuMas({ que, opciones }: { que: string; opciones: () => Opcion[] }) {
  const boton = useRef<HTMLButtonElement>(null);
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <button ref={boton} type="button" className="mas" data-quieto="" aria-label={`Opciones de ${que}`} title="Opciones" aria-haspopup="menu" aria-expanded={abierto}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setAbierto((a) => !a); }}><Icon name="dots" className="" /></button>
      {abierto && createPortal(<Lista opciones={opciones()} boton={boton.current!} que={que} cerrar={() => setAbierto(false)} />, document.body)}
    </>
  );
}

function Lista({ opciones, boton, que, cerrar }: { opciones: Opcion[]; boton: HTMLElement; que: string; cerrar: () => void }) {
  const caja = useRef<HTMLDivElement>(null);
  const [confirmando, setConfirmando] = useState(false);
  const fin = useRef(cerrar); fin.current = cerrar;
  useLayoutEffect(() => {
    const el = caja.current!, b = boton.getBoundingClientRect(), { offsetWidth: w, offsetHeight: h } = el;
    el.style.left = Math.max(8, Math.min(b.left, innerWidth - w - 8)) + 'px';
    el.style.top = Math.max(8, b.bottom + 4 + h > innerHeight - 8 ? b.top - h - 4 : b.bottom + 4) + 'px';
  }, [boton]);
  useEffect(() => {
    const el = caja.current!;
    el.querySelector<HTMLElement>('[role=menuitem]:not(:disabled)')?.focus({ preventScroll: true });
    const fuera = (e: Event) => { if (!el.contains(e.target as Node) && !boton.contains(e.target as Node)) fin.current(); };
    const cierra = (e: Event) => { if (!el.contains(e.target as Node)) fin.current(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); fin.current(); boton.focus(); } };
    document.addEventListener('pointerdown', fuera, true);
    document.addEventListener('scroll', cierra, true);
    window.addEventListener('resize', cierra);
    document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', fuera, true); document.removeEventListener('scroll', cierra, true); window.removeEventListener('resize', cierra); document.removeEventListener('keydown', esc, true); };
  }, [boton]);
  return (
    // Los eventos de React suben por el árbol aunque el menú esté en otro lado de la página: aquí se detienen.
    <div ref={caja} className="menu-mas" role="menu" aria-label={`Opciones de ${que}`} onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Tab') return cerrar();
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        const todas = [...caja.current!.querySelectorAll<HTMLElement>('[role=menuitem]:not(:disabled)')];
        todas[(todas.indexOf(document.activeElement as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1) + todas.length) % todas.length]?.focus();
      }}>
      {opciones.map((o, i) => 'titulo' in o ? <span key={i} className="label">{o.titulo}</span>
        : o.ir ? <Link key={i} role="menuitem" tabIndex={-1} href={o.ir} onClick={cerrar}>{o.texto}</Link>
        : <button key={i} type="button" role="menuitem" tabIndex={-1} className={o.peligro ? 'peligro' : undefined} disabled={o.apagado}
            onClick={() => { if (o.confirma && !confirmando) return setConfirmando(true); cerrar(); o.hacer?.(); }}>
            {o.icono && <Icon name={o.icono} size={14} />}<span>{o.confirma && confirmando ? o.confirma : o.texto}</span>
          </button>)}
    </div>
  );
}
