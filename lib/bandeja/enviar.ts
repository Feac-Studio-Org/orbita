import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cifrar, descifrar } from './cifrado';
import { gmailEnviar } from './gmail';
import { NoSalio, PUEDE_ENVIAR, type Salida } from './tipos';
import { zohoEnviar } from './zoho';

type Tomado = Salida & { cuenta: string; proveedor: string };

/**
 * Envía un borrador que la persona acaba de revisar en pantalla. `version` es la que vio: si cambió, la base no lo entrega.
 * Cada borrador se toma una sola vez. Si el servicio no alcanza a contestar, queda «por comprobar» y nunca se reintenta solo.
 */
export async function enviarBorrador(supabase: SupabaseClient, id: string, version: number): Promise<{ estado: 'sent' | 'failed' | 'unknown'; error?: string }> {
  const { data, error } = await supabase.rpc('mail_draft_take', { p_id: id, p_version: version });
  if (error) throw new Error(error.message);
  const c = data as Tomado;
  let estado: 'sent' | 'failed' | 'unknown' = 'sent', motivo: string | undefined;
  try {
    const { data: llave } = await supabase.rpc('mail_get_secret', { p_account: c.cuenta });
    if (!llave) throw new NoSalio('No se encontró la llave de esta cuenta. Conéctala de nuevo.');
    if (!PUEDE_ENVIAR({ provider: c.proveedor, email: c.de })) throw new NoSalio('Desde esta cuenta todavía no se puede enviar.');
    const guardar = async (s: object) => { await supabase.rpc('mail_save_secret', { p_account: c.cuenta, p_secret: cifrar(s) }); };
    if (c.proveedor === 'zoho') await zohoEnviar(descifrar(llave), c, guardar);
    else await gmailEnviar(descifrar(llave), c);
  } catch (e) {
    estado = e instanceof NoSalio ? 'failed' : 'unknown';
    motivo = e instanceof NoSalio ? e.message : 'La conexión se cortó antes de que el servicio confirmara.';
  }
  // Si esto fallara, el borrador se queda en «enviando» y a los tres minutos la persona puede decir si salió.
  await supabase.rpc('mail_draft_done', { p_id: id, p_status: estado, p_error: motivo ?? null });
  return { estado, error: motivo };
}
