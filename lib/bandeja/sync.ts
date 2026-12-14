import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cifrar, descifrar } from './cifrado';
import { gmailTraer, type GmailSecreto } from './gmail';
import { imapTraer, type ImapSecreto } from './imap';
import { outlookTraer, type OutlookSecreto } from './outlook';
import { zohoTraer, type ZohoSecreto } from './zoho';
import type { Correo, Cuenta, Lote, Regla } from './tipos';

/** Primera regla que coincide (por orden). Las reglas comparan sin mayúsculas ni tildes. */
export function proyectoPorReglas(c: Pick<Correo, 'from_name' | 'from_email' | 'subject' | 'folder'>, cuenta: Pick<Cuenta, 'email' | 'name'>, reglas: Regla[]) {
  const n = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  for (const r of [...reglas].sort((a, b) => a.position - b.position)) {
    const que = n(r.contains.trim());
    const donde = r.field === 'from' ? `${c.from_name} ${c.from_email}` : r.field === 'subject' ? c.subject : r.field === 'folder' ? c.folder : `${cuenta.email} ${cuenta.name}`;
    if (que && n(donde).includes(que)) return r.project_id;
  }
  return null;
}

async function leer(supabase: SupabaseClient, cuenta: Cuenta): Promise<Lote> {
  const { data: secreto, error } = await supabase.rpc('mail_get_secret', { p_account: cuenta.id });
  if (error || !secreto) throw new Error('No se encontró la llave de esta cuenta. Quítala y conéctala de nuevo.');
  return traer(secreto, cuenta);
}

function traer(secreto: string, cuenta: Cuenta): Promise<Lote> {
  if (cuenta.provider === 'zoho') return zohoTraer(descifrar<ZohoSecreto>(secreto), cuenta.sync_cursor);
  if (cuenta.provider === 'microsoft') return outlookTraer(descifrar<OutlookSecreto>(secreto), cuenta.sync_cursor);
  if (cuenta.provider === 'google') return gmailTraer(descifrar<GmailSecreto>(secreto), cuenta.email, cuenta.sync_cursor);
  return imapTraer(descifrar<ImapSecreto>(secreto), cuenta.sync_cursor);
}

/** Una cuenta: trae lo nuevo, le pone proyecto según las reglas y actualiza qué sigue sin leer. */
export async function sincronizarCuenta(supabase: SupabaseClient, userId: string, cuenta: Cuenta, reglas: Regla[]) {
  try {
    const lote = await leer(supabase, cuenta);
    if (lote.correos.length) {
      const filas = lote.correos.map((c) => ({ ...c, account_id: cuenta.id, user_id: userId, project_id: proyectoPorReglas(c, cuenta, reglas) }));
      for (let i = 0; i < filas.length; i += 200) {
        const { error } = await supabase.from('mail_messages').upsert(filas.slice(i, i + 200), { onConflict: 'account_id,remote_id', ignoreDuplicates: true });
        if (error) throw new Error('No se pudieron guardar los correos: ' + error.message);
      }
    }
    if (lote.noLeidos) {
      const { desde, ids } = lote.noLeidos;
      await supabase.from('mail_messages').update({ unread: false }).eq('account_id', cuenta.id).eq('unread', true).gte('sent_at', desde)
        .not('remote_id', 'in', `(${ids.map((x) => `"${x.replace(/"/g, '\\"')}"`).join(',') || '""'})`);
      for (let i = 0; i < ids.length; i += 200) {
        await supabase.from('mail_messages').update({ unread: true }).eq('account_id', cuenta.id).eq('unread', false).in('remote_id', ids.slice(i, i + 200));
      }
    }
    if (lote.secreto) {
      const { error } = await supabase.rpc('mail_save_secret', { p_account: cuenta.id, p_secret: cifrar(lote.secreto) });
      if (error) throw new Error('No se pudo guardar la llave nueva: ' + error.message);
    }
    await supabase.from('mail_accounts').update({ sync_cursor: lote.cursor, last_sync: new Date().toISOString(), last_error: null }).eq('id', cuenta.id);
    return { nuevos: lote.correos.length, error: null as string | null };
  } catch (e) {
    const msg = (e as Error).message.slice(0, 300);
    await supabase.from('mail_accounts').update({ last_sync: new Date().toISOString(), last_error: msg }).eq('id', cuenta.id);
    return { nuevos: 0, error: `${cuenta.email}: ${msg}` };
  }
}

/** Todas las cuentas de la persona. Sin `forzar`, salta las que se revisaron hace menos de un minuto. */
export async function sincronizarTodo(supabase: SupabaseClient, userId: string, forzar = false) {
  const [{ data: cuentas }, { data: reglas }] = await Promise.all([
    supabase.from('mail_accounts').select('*').eq('user_id', userId),
    supabase.from('mail_rules').select('id, field, contains, project_id, position').eq('user_id', userId),
  ]);
  const toca = ((cuentas ?? []) as Cuenta[]).filter((c) => forzar || !c.last_sync || Date.now() - new Date(c.last_sync).getTime() > 60_000);
  const r = await Promise.all(toca.map((c) => sincronizarCuenta(supabase, userId, c, (reglas ?? []) as Regla[])));
  return { nuevos: r.reduce((a, x) => a + x.nuevos, 0), errores: r.map((x) => x.error).filter(Boolean) as string[] };
}

export type CuentaCron = Cuenta & { user_id: string; secret: string; reglas: Regla[] };

/** Revisión automática (pg_cron cada 15 min): sin sesión, todo se guarda por funciones de la base que comprueban la clave. */
export async function sincronizarCron(supabase: SupabaseClient, clave: string, cuentas: CuentaCron[]) {
  const guardar = (c: CuentaCron, extra: { p_correos: unknown[]; p_no_leidos: unknown; p_cursor: unknown; p_error: string | null; p_secret?: string | null }) =>
    supabase.rpc('bandeja_cron_guardar', { p_clave: clave, p_cuenta: c.id, ...extra });
  const r = await Promise.all(cuentas.map(async (c) => {
    try {
      const lote = await traer(c.secret, c);
      const correos = lote.correos.map((x) => ({ ...x, project_id: proyectoPorReglas(x, c, c.reglas) }));
      const { data, error } = await guardar(c, { p_correos: correos, p_no_leidos: lote.noLeidos ?? null, p_cursor: lote.cursor, p_error: null, p_secret: lote.secreto ? cifrar(lote.secreto) : null });
      if (error) throw new Error('No se pudieron guardar los correos: ' + error.message);
      return { nuevos: Number(data ?? 0), error: null as string | null };
    } catch (e) {
      const msg = (e as Error).message.slice(0, 300);
      await guardar(c, { p_correos: [], p_no_leidos: null, p_cursor: null, p_error: msg });
      return { nuevos: 0, error: `${c.email}: ${msg}` };
    }
  }));
  return { cuentas: cuentas.length, nuevos: r.reduce((a, x) => a + x.nuevos, 0), errores: r.map((x) => x.error).filter(Boolean) as string[] };
}
