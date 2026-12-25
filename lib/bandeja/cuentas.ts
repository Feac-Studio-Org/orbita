import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { COLORES, type Proveedor } from './tipos';

/** Crea la cuenta (o, si ya estaba, solo renueva su llave) y guarda la llave cifrada. Solo para el servidor. */
export async function guardarCuenta(supabase: SupabaseClient, userId: string, provider: Proveedor, email: string, name: string, label: string, secreto: string, enviar = false) {
  const { data: ya } = await supabase.from('mail_accounts').select('id').eq('user_id', userId).eq('provider', provider).eq('email', email).maybeSingle();
  let id = ya?.id as string | undefined;
  if (id) {
    await supabase.from('mail_accounts').update({ last_error: null, can_send: enviar }).eq('id', id);
  } else {
    const { count } = await supabase.from('mail_accounts').select('id', { count: 'exact', head: true }).eq('user_id', userId);
    const { data, error } = await supabase.from('mail_accounts')
      .insert({ user_id: userId, provider, email, name: name.slice(0, 60), label, color: COLORES[(count ?? 0) % COLORES.length], position: count ?? 0, can_send: enviar })
      .select('id').single();
    if (error || !data) throw new Error('No se pudo guardar la cuenta: ' + (error?.message ?? ''));
    id = data.id as string;
  }
  const r = await supabase.rpc('mail_save_secret', { p_account: id, p_secret: secreto });
  if (r.error) throw new Error('No se pudo guardar la llave: ' + r.error.message);
  return id;
}
