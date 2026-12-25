import 'server-only';
import { isUtf8 } from 'node:buffer';
import { DIAS_INICIALES, DIAS_LEIDO, MAX_POR_CARPETA, NoSalio, resumen, YA_NO_ESTA, type Correo, type Lote, type Original, type Salida } from './tipos';

/** Zoho Mail por su API (OAuth). Se crea el cliente en api-console.zoho.com con ZOHO_CLIENT_ID y ZOHO_CLIENT_SECRET. */
export const ZOHO_SCOPES = ['ZohoMail.accounts.READ', 'ZohoMail.folders.READ', 'ZohoMail.messages.READ'];
/** Se pide aparte, solo para las cuentas desde las que la persona quiere enviar. */
const ZOHO_ENVIO = 'ZohoMail.messages.CREATE';
const ACCOUNTS_DEFAULT = 'https://accounts.zoho.com';

export type ZohoSecreto = { refresh_token: string; accounts: string; account_id: string; acceso?: string; vence?: number };

export function zohoConfigurado() {
  return !!(process.env.ZOHO_CLIENT_ID && process.env.ZOHO_CLIENT_SECRET);
}

/** Solo se aceptan servidores de cuentas de Zoho (cambian según el centro de datos: .com, .eu, .in…). */
export function servidorZoho(s?: string | null) {
  return s && /^https:\/\/accounts\.zoho\.[a-z.]{2,12}$/.test(s) ? s : ACCOUNTS_DEFAULT;
}
const apiMail = (accounts: string) => accounts.replace('://accounts.', '://mail.');

export function zohoAuthUrl(redirectUri: string, state: string, enviar = false) {
  const q = new URLSearchParams({
    scope: [...ZOHO_SCOPES, ...(enviar ? [ZOHO_ENVIO] : [])].join(','), client_id: process.env.ZOHO_CLIENT_ID!, response_type: 'code',
    access_type: 'offline', prompt: 'consent', redirect_uri: redirectUri, state,
  });
  return `${ACCOUNTS_DEFAULT}/oauth/v2/auth?${q}`;
}

async function token(accounts: string, body: Record<string, string>) {
  const r = await fetch(`${accounts}/oauth/v2/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.ZOHO_CLIENT_ID!, client_secret: process.env.ZOHO_CLIENT_SECRET!, ...body }), cache: 'no-store',
  });
  const t = (await r.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string };
  if (t.error === 'Access Denied') throw new Error('Zoho pidió esperar unos minutos antes de volver a leer esta cuenta.');
  if (!r.ok || !t.access_token) throw new Error('Zoho no dio acceso' + (t.error ? `: ${t.error}` : '.'));
  return t;
}

class ErrorZoho extends Error {
  sinAcceso: boolean;
  constructor(public estado: number, ruta: string, cuerpo: string) {
    super(`Zoho respondió ${estado} en ${ruta}`);
    this.sinAcceso = estado === 401 || /INVALID_OAUTHTOKEN/i.test(cuerpo);
  }
}

/**
 * Zoho solo entrega 10 accesos cada 10 minutos y cada uno dura una hora: se guarda cifrado con la llave y se reutiliza.
 * Cuando hubo que pedir uno nuevo, `secreto` lo trae para guardarlo.
 */
async function conAcceso<T>(s: ZohoSecreto, usar: (acceso: string) => Promise<T>): Promise<{ r: T; acceso: string; secreto?: ZohoSecreto }> {
  if (s.acceso && (s.vence ?? 0) > Date.now() + 60_000) {
    try {
      return { r: await usar(s.acceso), acceso: s.acceso };
    } catch (e) {
      if (!(e instanceof ErrorZoho && e.sinAcceso)) throw e;
    }
  }
  const t = await token(s.accounts, { refresh_token: s.refresh_token, grant_type: 'refresh_token' });
  const acceso = t.access_token!;
  return { r: await usar(acceso), acceso, secreto: { ...s, acceso, vence: Date.now() + (t.expires_in ?? 3600) * 1000 } };
}

/** El original llega como texto dentro de un JSON. Si trae letras sin codificar, se recuperan sus bytes para leerlas con su propio juego de caracteres. */
function bytes(t: string) {
  if (!/[^\x00-\xff]/.test(t)) {
    const b = Buffer.from(t, 'latin1');
    if (!/charset="?utf-?8/i.test(t) || isUtf8(b)) return b;
  }
  return Buffer.from(t, 'utf8');
}

/** El correo completo, con su texto, imágenes y adjuntos. */
export async function zohoOriginal(s: ZohoSecreto, id: string): Promise<Original> {
  try {
    const { r, secreto } = await conAcceso(s, (acc) => api<{ content?: string }>(s.accounts, acc, `/accounts/${s.account_id}/messages/${encodeURIComponent(id)}/originalmessage`));
    if (!r?.content) throw new Error(YA_NO_ESTA);
    return { fuente: bytes(r.content), secreto };
  } catch (e) {
    throw e instanceof ErrorZoho && !e.sinAcceso && (e.estado === 404 || e.estado === 400) ? new Error(YA_NO_ESTA) : e;
  }
}

/** Envía o responde en texto simple. Lanza NoSalio cuando Zoho lo rechazó; un corte o un error de su servidor deja la duda. */
export async function zohoEnviar(s: ZohoSecreto, c: Salida, guardar: (s: ZohoSecreto) => Promise<void>) {
  let rechazado = false; // Zoho no aceptó el acceso: el correo no salió
  const mandar = async (acceso: string) => {
    rechazado = false;
    const r = await fetch(`${apiMail(s.accounts)}/api/accounts/${s.account_id}/messages${c.responde ? `/${encodeURIComponent(c.responde)}` : ''}`, {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(25_000),
      headers: { Authorization: `Zoho-oauthtoken ${acceso}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        fromAddress: c.de, toAddress: c.para.replace(/, /g, ','), ...(c.cc ? { ccAddress: c.cc.replace(/, /g, ',') } : {}),
        subject: c.asunto, content: c.cuerpo, mailFormat: 'plaintext', encoding: 'UTF-8', ...(c.responde ? { action: 'reply' } : {}),
      }),
    });
    const cuerpo = await r.text().catch(() => '');
    if (r.ok) return;
    const e = new ErrorZoho(r.status, '/messages', cuerpo);
    rechazado = e.sinAcceso;
    if (e.sinAcceso || r.status >= 500) throw e; // sin acceso: conAcceso pide otro y repite, porque Zoho no lo tomó
    if (/INVALID_OAUTHSCOPE/i.test(cuerpo)) throw new NoSalio('Zoho no dio permiso para enviar. Activa el envío de nuevo en Cuentas y reglas.');
    throw new NoSalio(`Zoho no aceptó el correo (${r.status}). Revisa las direcciones e intenta de nuevo.`);
  };
  let acceso = s;
  if (!s.acceso || (s.vence ?? 0) <= Date.now() + 60_000) {
    // El acceso se pide antes: si falla aquí, es seguro que no salió nada.
    try {
      const t = await token(s.accounts, { refresh_token: s.refresh_token, grant_type: 'refresh_token' });
      acceso = { ...s, acceso: t.access_token!, vence: Date.now() + (t.expires_in ?? 3600) * 1000 };
    } catch (e) {
      throw new NoSalio((e as Error).message);
    }
    await guardar(acceso);
  }
  try {
    const { secreto } = await conAcceso(acceso, mandar);
    if (secreto) await guardar(secreto).catch(() => {}); // el correo ya salió: que esto falle no lo cambia
  } catch (e) {
    throw rechazado ? new NoSalio('Zoho ya no da acceso a esta cuenta. Conéctala de nuevo.') : e;
  }
}

async function api<T>(accounts: string, access: string, path: string): Promise<T> {
  const r = await fetch(`${apiMail(accounts)}/api${path}`, { headers: { Authorization: `Zoho-oauthtoken ${access}` }, cache: 'no-store' });
  if (!r.ok) throw new ErrorZoho(r.status, path.split('?')[0], await r.text().catch(() => ''));
  return ((await r.json()) as { data: T }).data;
}

/** Cambia el código de la vuelta por acceso permanente y devuelve la cuenta de correo principal. */
export async function zohoConectar(code: string, redirectUri: string, accountsServer: string | null) {
  const accounts = servidorZoho(accountsServer);
  const t = await token(accounts, { code, redirect_uri: redirectUri, grant_type: 'authorization_code' });
  if (!t.refresh_token) throw new Error('Zoho no entregó acceso permanente. Quita Órbita en accounts.zoho.com → Sesiones → Aplicaciones conectadas e intenta de nuevo.');
  const cuentas = await api<{ accountId: string; primaryEmailAddress?: string; mailboxAddress?: string; displayName?: string }[]>(accounts, t.access_token!, '/accounts');
  const c = cuentas[0];
  if (!c) throw new Error('Esa cuenta de Zoho no tiene buzón de correo.');
  const secreto: ZohoSecreto = { refresh_token: t.refresh_token, accounts, account_id: String(c.accountId) };
  return { email: (c.primaryEmailAddress || c.mailboxAddress || '').toLowerCase(), nombre: c.displayName ?? '', secreto };
}

type ZFolder = { folderId: string; folderName: string; folderType?: string; path?: string };
type ZMsg = {
  messageId: string; folderId: string; subject?: string; summary?: string; sender?: string; fromAddress?: string;
  receivedTime: string; status?: string; hasAttachment?: string;
};
const OMITIR = new Set(['Sent', 'Drafts', 'Trash', 'Spam', 'Outbox', 'Templates', 'Snoozed']);
const NOMBRE: Record<string, string> = { Inbox: 'Bandeja principal' };

/** Correos nuevos de todas las carpetas que reciben (no Enviados, Borradores, Papelera ni Spam). */
export async function zohoTraer(s: ZohoSecreto, cursor: Record<string, any>): Promise<Lote> {
  const base = `/accounts/${s.account_id}`;
  const { r: todas, acceso: acc, secreto } = await conAcceso(s, (a) => api<ZFolder[]>(s.accounts, a, `${base}/folders`));
  const carpetas = todas.filter((f) => !OMITIR.has(f.folderType ?? '')).slice(0, 15);
  const inicio = Date.now() - DIAS_INICIALES * 864e5;
  const desdeLeido = Date.now() - DIAS_LEIDO * 864e5;
  const correos: Correo[] = [];
  const noLeidos: string[] = [];
  const nuevo: Record<string, number> = {};
  for (const f of carpetas) {
    const ultimo = Number(cursor[f.folderId] ?? inicio);
    let tope = ultimo;
    const lista = await api<ZMsg[]>(s.accounts, acc, `${base}/messages/view?folderId=${f.folderId}&limit=${MAX_POR_CARPETA}&sortorder=false`);
    for (const m of lista) {
      const t = Number(m.receivedTime);
      const sinLeer = String(m.status) === '0';
      if (t >= desdeLeido && sinLeer) noLeidos.push(String(m.messageId));
      if (t <= ultimo) continue;
      tope = Math.max(tope, t);
      correos.push({
        remote_id: String(m.messageId), folder: NOMBRE[f.folderName] ?? f.folderName,
        from_name: m.sender && m.sender !== m.fromAddress ? m.sender : '', from_email: (m.fromAddress ?? '').toLowerCase(),
        subject: m.subject ?? '', snippet: resumen(m.summary ?? ''), sent_at: new Date(t).toISOString(),
        unread: sinLeer, has_attachments: m.hasAttachment === '1',
        web_url: `${apiMail(s.accounts)}/zm/#mail/folder/${f.folderId}/p/${m.messageId}`,
      });
    }
    nuevo[f.folderId] = tope;
  }
  return { correos, cursor: nuevo, noLeidos: { desde: new Date(desdeLeido).toISOString(), ids: noLeidos }, secreto };
}
