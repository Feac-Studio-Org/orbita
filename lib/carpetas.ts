'use server';
import { revalidatePath } from 'next/cache';
import type { Grupo } from './orden';
import { requireUser } from './supabase/server';

type Db = Awaited<ReturnType<typeof requireUser>>['supabase'];
const nombre = (n: string) => String(n ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
const aviso = (e: { code?: string; message: string }) =>
  e.code === '42501' ? 'Solo los dueños y socios del espacio pueden cambiar sus carpetas y su orden.'
    : e.code === '23503' ? 'Esa carpeta ya no existe. Recarga la página.' : 'No se pudo guardar: ' + e.message;

const ordenar = (db: Db, espacio: string, orden: Grupo[]) => db.rpc('ordenar_proyectos', { p_space: espacio, p_orden: orden });

export async function guardarOrden(espacio: string, orden: Grupo[]) {
  const { supabase } = await requireUser();
  const { error } = await ordenar(supabase, espacio, orden);
  revalidatePath('/', 'layout');
  return { error: error ? aviso(error) : '' };
}

/** La carpeta llega con su id puesto para que aparezca en pantalla sin esperar. */
export async function crearCarpeta(espacio: string, id: string, texto: string, orden: Grupo[]) {
  const { supabase } = await requireUser();
  if (!nombre(texto)) return { error: 'Escribe el nombre de la carpeta.' };
  const { error } = await supabase.from('project_folders').insert({ id, space_id: espacio, name: nombre(texto), position: orden.length });
  const r = error ? { error } : await ordenar(supabase, espacio, orden);
  revalidatePath('/', 'layout');
  return { error: r.error ? aviso(r.error) : '' };
}

export async function renombrarCarpeta(id: string, texto: string) {
  const { supabase } = await requireUser();
  if (!nombre(texto)) return { error: 'Escribe el nombre de la carpeta.' };
  const { data, error } = await supabase.from('project_folders').update({ name: nombre(texto) }).eq('id', id).select('id');
  revalidatePath('/', 'layout');
  return { error: error ? aviso(error) : data?.length ? '' : aviso({ code: '42501', message: '' }) };
}

/** Quita solo la carpeta: sus proyectos quedan sueltos en el espacio, con todo lo que tienen. */
export async function quitarCarpeta(id: string) {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from('project_folders').delete().eq('id', id).select('id');
  revalidatePath('/', 'layout');
  return { error: error ? aviso(error) : data?.length ? '' : aviso({ code: '42501', message: '' }) };
}
