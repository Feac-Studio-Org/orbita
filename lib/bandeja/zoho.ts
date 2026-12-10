import 'server-only';
import { DIAS_INICIALES, DIAS_LEIDO, MAX_POR_CARPETA, resumen, type Correo, type Lote } from './tipos';

/** Zoho Mail por su API (OAuth). Se crea el cliente en api-console.zoho.com con ZOHO_CLIENT_ID y ZOHO_CLIENT_SECRET. */
export const ZOHO_SCOPES = ['ZohoMail.accounts.READ', 'ZohoMail.folders.READ', 'ZohoMail.messages.READ'];
const ACCOUNTS_DEFAULT = 'https://accounts.zoho.com';

export type ZohoSecreto = { refresh_token: string; accounts: string; account_id: string };

export function zohoConfigurado() {
  return !!(process.env.ZOHO_CLIENT_ID && process.env.ZOHO_CLIENT_SECRET);
}

/** Solo se aceptan servidores de cuentas de Zoho (cambian según el centro de datos: .com, .eu, .in…). */
export function servidorZoho(s?: string | null) {
  return s && /^https:\/\/accounts\.zoho\.[a-z.]{2,12}$/.test(s) ? s : ACCOUNTS_DEFAULT;
}
const apiMail = (accounts: string) => accounts.replace('://accounts.', '://mail.');

export function zohoAuthUrl(redirectUri: string, state: string) {
  const q = new URLSearchParams({
    scope: ZOHO_SCOPES.join(','), client_id: process.env.ZOHO_CLIENT_ID!, response_type: 'code',
    access_type: 'offline', prompt: 'consent', redirect_uri: redirectUri, state,
  });
  return `${ACCOUNTS_DEFAULT}/oauth/v2/auth?${q}`;
}

async function token(accounts: string, body: Record<string, string>) {
  const r = await fetch(`${accounts}/oauth/v2/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.ZOHO_CLIENT_ID!, client_secret: process.env.ZOHO_CLIENT_SECRET!, ...body }), cache: 'no-store',
  });
  const t = (await r.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; error?: string };
  if (!r.ok || !t.access_token) throw new Error('Zoho no dio acceso' + (t.error ? `: ${t.error}` : '.'));
  return t;
}

async function api<T>(accounts: string, access: string, path: string): Promise<T> {
  const r = await fetch(`${apiMail(accounts)}/api${path}`, { headers: { Authorization: `Zoho-oauthtoken ${access}` }, cache: 'no-store' });
  if (!r.ok) throw new Error(`Zoho respondió ${r.status} en ${path.split('?')[0]}`);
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
  const { access_token } = await token(s.accounts, { refresh_token: s.refresh_token, grant_type: 'refresh_token' });
  const acc = access_token!;
  const base = `/accounts/${s.account_id}`;
  const carpetas = (await api<ZFolder[]>(s.accounts, acc, `${base}/folders`)).filter((f) => !OMITIR.has(f.folderType ?? '')).slice(0, 15);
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
  return { correos, cursor: nuevo, noLeidos: { desde: new Date(desdeLeido).toISOString(), ids: noLeidos } };
}
