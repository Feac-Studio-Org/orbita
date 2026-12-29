'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/supabase/server';
import { bandejaConfigurada, cifrar } from './bandeja/cifrado';
import { FORMA_TOKEN, leerCrm } from './crm';

const volver = (msg: string, kind: 'error' | 'ok' = 'error') => redirect(`/ajustes/crm?${kind}=${encodeURIComponent(msg)}`);

/** El token se prueba antes de guardarlo y queda cifrado. No vuelve a salir en pantalla. */
export async function conectarCrm(f: FormData) {
  const { supabase } = await requireUser();
  const token = String(f.get('token') ?? '').trim();
  if (!bandejaConfigurada()) volver('Falta configurar la llave de cifrado en el servidor.');
  if (!FORMA_TOKEN.test(token)) volver('Ese no parece un token del CRM. Empieza por «ggcrm_»; cópialo completo.');
  let fallo = '';
  try { await leerCrm(token); } catch (e) { fallo = (e as Error).message; }
  if (fallo) volver(fallo);
  const { error } = await supabase.rpc('crm_guardar', { p_secret: cifrar({ token }) });
  if (error) volver('No se pudo guardar la conexión.');
  revalidatePath('/', 'layout');
  volver('CRM conectado. Tus ventas salen en Inicio.', 'ok');
}

export async function quitarCrm() {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc('crm_quitar');
  if (error) volver('No se pudo desconectar.');
  revalidatePath('/', 'layout');
  volver('CRM desconectado. Revoca también el token en el CRM, en Configuración.', 'ok');
}
