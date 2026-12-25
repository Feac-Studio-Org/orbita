'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/supabase/server';
import { cifrar } from './cifrado';
import { adivinarServidor, imapProbar, type ImapSecreto } from './imap';
import { proyectoPorReglas, sincronizarTodo } from './sync';
import { guardarCuenta } from './cuentas';
import { enviarBorrador } from './enviar';
import { COLORES, ETIQUETAS, type Regla } from './tipos';

const s = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const volver = (path: string, msg: string, kind: 'error' | 'ok' = 'error') => redirect(`${path}${path.includes('?') ? '&' : '?'}${kind}=${encodeURIComponent(msg)}`);
const etiqueta = (v: string) => (ETIQUETAS.some(([k]) => k === v) ? v : 'personal');
/** Solo rutas internas de la bandeja, para no redirigir a cualquier parte. */
const desde = (f: FormData, def = '/bandeja') => { const v = s(f, 'from'); return v.startsWith('/bandeja') ? v : def; };

/** La llama la página al abrirse y cada pocos minutos mientras está abierta. */
export async function sincronizarBandeja(forzar = false) {
  const { supabase, user } = await requireUser();
  const r = await sincronizarTodo(supabase, user.id, forzar);
  if (r.nuevos) revalidatePath('/', 'layout');
  return r;
}

/** Cuenta por IMAP: se prueba antes de guardar, y la contraseña queda cifrada. */
export async function agregarImap(f: FormData) {
  const { supabase, user } = await requireUser();
  const email = s(f, 'email').toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) volver('/bandeja/cuentas', 'Escribe un correo válido.');
  if (/@(outlook|hotmail|live|msn)\.[a-z.]+$/.test(email)) volver('/bandeja/cuentas', 'Microsoft ya no deja entrar por IMAP con contraseña. Usa el botón Conectar Outlook.');
  const secreto: ImapSecreto = { host: s(f, 'host') || adivinarServidor(email), port: Number(s(f, 'port')) || 993, user: s(f, 'user') || email, pass: String(f.get('pass') ?? '') };
  if (!secreto.pass) volver('/bandeja/cuentas', 'Falta la contraseña de aplicación.');
  try {
    await imapProbar(secreto);
  } catch (e) {
    volver('/bandeja/cuentas', (e as Error).message);
  }
  try {
    await guardarCuenta(supabase, user.id, 'imap', email, s(f, 'name'), etiqueta(s(f, 'label')), cifrar(secreto));
  } catch (e) {
    volver('/bandeja/cuentas', (e as Error).message);
  }
  revalidatePath('/', 'layout');
  volver('/bandeja/cuentas', `${email} conectada. Los correos aparecen al abrir la Bandeja.`, 'ok');
}

export async function actualizarCuenta(f: FormData) {
  const { supabase } = await requireUser();
  const color = s(f, 'color');
  await supabase.from('mail_accounts').update({
    name: s(f, 'name').slice(0, 60), label: etiqueta(s(f, 'label')), ...(COLORES.includes(color) ? { color } : {}),
  }).eq('id', s(f, 'id'));
  revalidatePath('/', 'layout');
  volver('/bandeja/cuentas', 'Cuenta actualizada.', 'ok');
}

/** Quitar una cuenta borra su llave y los correos guardados de ella. El correo en sí sigue intacto en su servidor. */
export async function quitarCuenta(f: FormData) {
  const { supabase } = await requireUser();
  await supabase.from('mail_accounts').delete().eq('id', s(f, 'id'));
  revalidatePath('/', 'layout');
  volver('/bandeja/cuentas', 'Cuenta quitada de Órbita.', 'ok');
}

export async function asignarProyecto(f: FormData) {
  const { supabase } = await requireUser();
  const pid = s(f, 'project');
  const { error } = await supabase.from('mail_messages').update({ project_id: pid || null, project_manual: true }).eq('id', s(f, 'id'));
  const from = desde(f);
  if (error) volver(from, 'No se pudo asignar: ' + error.message);
  revalidatePath('/bandeja');
  volver(from, pid ? 'Proyecto asignado.' : 'Quedó sin proyecto.', 'ok');
}

/** Tarea en el proyecto con el remitente, la fecha y el enlace al correo. */
export async function tareaDesdeCorreo(f: FormData) {
  const { supabase } = await requireUser();
  const from = desde(f);
  const { data: c } = await supabase.from('mail_messages').select('id, subject, from_name, from_email, sent_at, web_url, snippet').eq('id', s(f, 'id')).single();
  const { data: p } = await supabase.from('projects').select('id').eq('id', s(f, 'project')).single();
  if (!c || !p) volver(from, 'Elige un proyecto.');
  const titulo = (s(f, 'title') || c!.subject || 'Responder correo').slice(0, 300);
  const fecha = new Date(c!.sent_at).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short' });
  const desc = [
    `Correo de ${c!.from_name ? `${c!.from_name} <${c!.from_email}>` : c!.from_email}, ${fecha}.`,
    c!.subject ? `Asunto: ${c!.subject}` : '',
    c!.snippet ? `> ${c!.snippet}` : '',
    c!.web_url ? `[Abrir el correo](${c!.web_url})` : '',
  ].filter(Boolean).join('\n\n');
  const { data, error } = await supabase.from('issues').insert({ project_id: p!.id, title: titulo, description: desc, priority: 'medium', type: 'task' }).select('key').single();
  if (error) volver(from, 'No se pudo crear la tarea: ' + error.message);
  await supabase.from('mail_messages').update({ project_id: p!.id, project_manual: true }).eq('id', c!.id);
  revalidatePath('/', 'layout');
  redirect(`/t/${data!.key}`);
}

export async function crearRegla(f: FormData) {
  const { supabase, user } = await requireUser();
  const field = s(f, 'field');
  if (!['from', 'subject', 'folder', 'account'].includes(field) || !s(f, 'contains') || !s(f, 'project')) volver('/bandeja/cuentas', 'Completa la regla.');
  const { count } = await supabase.from('mail_rules').select('id', { count: 'exact', head: true }).eq('user_id', user.id);
  const { error } = await supabase.from('mail_rules').insert({ user_id: user.id, field, contains: s(f, 'contains').slice(0, 120), project_id: s(f, 'project'), position: count ?? 0 });
  if (error) volver('/bandeja/cuentas', 'No se pudo crear la regla: ' + error.message);
  volver('/bandeja/cuentas', 'Regla creada. Usa «Aplicar a los correos guardados» si quieres que cuente para los que ya están.', 'ok');
}

export async function borrarRegla(f: FormData) {
  const { supabase } = await requireUser();
  await supabase.from('mail_rules').delete().eq('id', s(f, 'id'));
  volver('/bandeja/cuentas', 'Regla borrada.', 'ok');
}

/** Vuelve a pasar las reglas por los correos guardados, sin tocar los que asignaste a mano. */
export async function aplicarReglas() {
  const { supabase, user } = await requireUser();
  const [{ data: reglas }, { data: cuentas }, { data: correos }] = await Promise.all([
    supabase.from('mail_rules').select('id, field, contains, project_id, position').eq('user_id', user.id),
    supabase.from('mail_accounts').select('id, email, name').eq('user_id', user.id),
    supabase.from('mail_messages').select('id, account_id, from_name, from_email, subject, folder, project_id').eq('user_id', user.id).eq('project_manual', false).limit(5000),
  ]);
  const porCuenta = new Map((cuentas ?? []).map((c) => [c.id, c]));
  const cambios = new Map<string | null, string[]>();
  for (const c of correos ?? []) {
    const cu = porCuenta.get(c.account_id);
    if (!cu) continue;
    const nuevo = proyectoPorReglas(c, cu, (reglas ?? []) as Regla[]);
    if (nuevo !== c.project_id) cambios.set(nuevo, [...(cambios.get(nuevo) ?? []), c.id]);
  }
  let n = 0;
  for (const [pid, ids] of cambios) {
    for (let i = 0; i < ids.length; i += 200) {
      await supabase.from('mail_messages').update({ project_id: pid }).in('id', ids.slice(i, i + 200));
    }
    n += ids.length;
  }
  revalidatePath('/bandeja');
  volver('/bandeja/cuentas', n ? `Reglas aplicadas: ${n} correos cambiaron de proyecto.` : 'Las reglas ya estaban al día.', 'ok');
}

/** App de escritorio: pase de un solo uso para conectar la cuenta en el navegador del sistema, donde ya están abiertas las cuentas. */
export async function paseNavegador(proveedor: string, grupo: string, enviar = false) {
  const { supabase } = await requireUser();
  const p = proveedor === 'google' || proveedor === 'microsoft' ? proveedor : 'zoho';
  const { data, error } = await supabase.rpc('bandeja_pase_crear', { p_proveedor: p, p_etiqueta: etiqueta(grupo), p_enviar: enviar });
  if (error || !data) return { error: 'No se pudo preparar la conexión. Intenta de nuevo.' };
  return { ruta: `/api/bandeja/navegador?pase=${data as string}` };
}

/** Guarda el borrador (nuevo o ya empezado). «revisar» lleva a la pantalla donde se lee tal como saldrá. */
export async function guardarBorrador(f: FormData) {
  const { supabase } = await requireUser();
  const id = s(f, 'id'), responde = s(f, 'reply_to');
  const datos = { account_id: s(f, 'account'), to_addrs: s(f, 'to'), cc_addrs: s(f, 'cc'), subject: s(f, 'subject').slice(0, 300), body: String(f.get('body') ?? '').slice(0, 50_000) };
  const r = id
    ? await supabase.from('mail_drafts').update({ ...datos, status: 'draft', error: null, origin: 'person' }).eq('id', id).select('id').maybeSingle()
    : await supabase.from('mail_drafts').insert({ ...datos, reply_to: responde || null }).select('id').maybeSingle();
  if (r.error || !r.data) return { error: r.error?.message ?? 'Ese borrador ya se envió o ya no existe.' };
  revalidatePath('/bandeja', 'layout');
  redirect(s(f, 'que') === 'revisar' ? `/bandeja/borradores/${r.data.id}` : `/bandeja/borradores?ok=${encodeURIComponent('Borrador guardado.')}`);
}

/** Solo se llama desde la pantalla de revisión, con la versión que la persona leyó. */
export async function enviarRevisado(f: FormData) {
  const { supabase } = await requireUser();
  const ruta = `/bandeja/borradores/${encodeURIComponent(s(f, 'id'))}`;
  let r: Awaited<ReturnType<typeof enviarBorrador>>;
  try {
    r = await enviarBorrador(supabase, s(f, 'id'), Number(s(f, 'version')));
  } catch (e) {
    const m = (e as Error).message;
    // Un segundo clic no es un error: la pantalla ya muestra cómo va el primero.
    return /ya se (está enviando|había enviado)/.test(m) ? redirect(ruta) : volver(ruta, m);
  }
  revalidatePath('/bandeja', 'layout');
  redirect(r.estado === 'sent' ? `${ruta}?ok=${encodeURIComponent('Correo enviado.')}` : ruta);
}

export async function resolverBorrador(f: FormData) {
  const { supabase } = await requireUser();
  const ruta = `/bandeja/borradores/${encodeURIComponent(s(f, 'id'))}`, salio = s(f, 'salio') === 'si';
  const { error } = await supabase.rpc('mail_draft_resolve', { p_id: s(f, 'id'), p_sent: salio });
  if (error) volver(ruta, error.message);
  revalidatePath('/bandeja', 'layout');
  volver(ruta, salio ? 'Quedó como enviado.' : 'Volvió a ser un borrador. Puedes enviarlo de nuevo.', 'ok');
}

export async function borrarBorrador(f: FormData) {
  const { supabase } = await requireUser();
  const { error, count } = await supabase.from('mail_drafts').delete({ count: 'exact' }).eq('id', s(f, 'id'));
  if (error || !count) volver('/bandeja/borradores', 'No se pudo borrar: puede que ya se haya enviado.');
  revalidatePath('/bandeja', 'layout');
  volver('/bandeja/borradores', 'Borrador borrado.', 'ok');
}
