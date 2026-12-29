import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { bandejaConfigurada, descifrar } from './bandeja/cifrado';
import type { Actividad, Oportunidad } from './crm-resumen';

/** La dirección es fija: si se pudiera escribir, el token podría terminar en otro servidor. */
export const CRM_URL = process.env.CRM_URL ?? 'https://g-crm.feac.app';
export const FORMA_TOKEN = /^ggcrm_[A-Za-z0-9_-]{8}_[A-Za-z0-9_-]{43}$/;

export class ErrorCrm extends Error {}
const MOTIVOS: Record<string, string> = {
  no_autenticado: 'El CRM ya no acepta el token: venció, lo revocaron o está mal copiado. Crea otro y conéctalo de nuevo.',
  sin_alcance: 'Al token le falta un permiso. Créalo con oportunidades:leer y actividades:leer.',
  producto_inactivo: 'La empresa no tiene el CRM activo.',
  funcion_no_incluida: 'El plan de la empresa en el CRM no trae la conexión con otros sistemas.',
};

async function pedir<T>(token: string, ruta: string): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`${CRM_URL}/api/v1/${ruta}`, { headers: { authorization: `Bearer ${token}` }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(6000) });
  } catch {
    throw new ErrorCrm('El CRM no respondió. Vuelve a intentar en un momento.');
  }
  const cuerpo = (await r.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!r.ok || !cuerpo) throw new ErrorCrm(MOTIVOS[cuerpo?.error ?? ''] ?? 'El CRM no respondió bien. Vuelve a intentar en un momento.');
  return cuerpo;
}

/** Todas las oportunidades abiertas, de a 500. Con más de 2.000 se dice que hay más, en vez de dar una suma incompleta como si fuera completa. */
export async function leerCrm(token: string): Promise<{ oportunidades: Oportunidad[]; hayMas: boolean; actividades: Actividad[] }> {
  const abiertas = async () => {
    const lista: Oportunidad[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 4; i++) {
      const p: { datos: Oportunidad[]; siguiente: string | null } = await pedir(token, `oportunidades?estado=abierta&limite=500${cursor ? `&despues_de=${encodeURIComponent(cursor)}` : ''}`);
      lista.push(...p.datos);
      cursor = p.siguiente;
      if (!cursor) break;
    }
    return { lista, hayMas: !!cursor };
  };
  const [o, a] = await Promise.all([abiertas(), pedir<{ datos: Actividad[] }>(token, 'actividades?pendientes=1&limite=500')]);
  return { oportunidades: o.lista, hayMas: o.hayMas, actividades: a.datos };
}

/** El token de quien tiene la sesión, o null si no ha conectado el CRM. */
export async function tokenCrm(supabase: SupabaseClient): Promise<string | null> {
  if (!bandejaConfigurada()) return null;
  const { data } = await supabase.rpc('crm_leer');
  if (!data) return null;
  try { return descifrar<{ token: string }>(data as string).token; } catch { return null; }
}
