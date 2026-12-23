import 'server-only';
import { DIAS_INICIALES, DIAS_LEIDO, MAX_POR_CARPETA, resumen, YA_NO_ESTA, type Correo, type Lote, type Original } from './tipos';

/**
 * Outlook, Hotmail y Microsoft 365 por Microsoft Graph (OAuth). Solo lectura.
 * El cliente se registra en entra.microsoft.com (cuentas personales y de organizaciones): MICROSOFT_CLIENT_ID y MICROSOFT_CLIENT_SECRET.
 */
export const OUTLOOK_SCOPES = ['openid', 'email', 'offline_access', 'User.Read', 'Mail.Read'];
const LOGIN = 'https://login.microsoftonline.com/common/oauth2/v2.0';
const GRAPH = 'https://graph.microsoft.com/v1.0/me';

/** Microsoft cambia la llave cada vez que se usa: la nueva se guarda en cada revisión (ver `secreto` en Lote). */
export type OutlookSecreto = { refresh_token: string };

export function outlookConfigurado() {
  return !!(process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_CLIENT_SECRET);
}

export function outlookAuthUrl(redirectUri: string, state: string) {
  const q = new URLSearchParams({
    client_id: process.env.MICROSOFT_CLIENT_ID!, response_type: 'code', redirect_uri: redirectUri, response_mode: 'query',
    scope: OUTLOOK_SCOPES.join(' '), state, prompt: 'select_account',
  });
  return `${LOGIN}/authorize?${q}`;
}

async function token(body: Record<string, string>) {
  const r = await fetch(`${LOGIN}/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.MICROSOFT_CLIENT_ID!, client_secret: process.env.MICROSOFT_CLIENT_SECRET!, scope: OUTLOOK_SCOPES.join(' '), ...body }),
    cache: 'no-store',
  });
  const t = (await r.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; error?: string; error_description?: string };
  if (!r.ok || !t.access_token) {
    if (t.error === 'invalid_grant') throw new Error('Microsoft ya no da acceso a esta cuenta. Quítala y conéctala de nuevo.');
    throw new Error('Microsoft no dio acceso' + (t.error_description ? `: ${t.error_description.split('\r\n')[0].slice(0, 160)}` : '.'));
  }
  return t;
}

async function get<T>(access: string, path: string): Promise<T> {
  const r = await fetch(`${GRAPH}${path}`, { headers: { Authorization: `Bearer ${access}` }, cache: 'no-store' });
  if (!r.ok) {
    if (r.status === 404 && path.startsWith('/mailFolders')) throw new Error('Esta cuenta de Microsoft no tiene buzón de Outlook.');
    throw new Error(`Outlook respondió ${r.status}`);
  }
  return (await r.json()) as T;
}

/** Cambia el código de la vuelta por acceso permanente y devuelve el correo de la cuenta. */
export async function outlookConectar(code: string, redirectUri: string) {
  const t = await token({ code, redirect_uri: redirectUri, grant_type: 'authorization_code' });
  if (!t.refresh_token) throw new Error('Microsoft no entregó acceso permanente. Intenta de nuevo y acepta todos los permisos.');
  const yo = await get<{ mail?: string | null; userPrincipalName?: string; displayName?: string }>(t.access_token!, '?$select=mail,userPrincipalName,displayName');
  const email = (yo.mail || yo.userPrincipalName || '').toLowerCase();
  if (!email.includes('@')) throw new Error('Microsoft no dijo cuál es el correo de esta cuenta.');
  await get(t.access_token!, '/mailFolders/inbox?$select=id'); // que de verdad tenga buzón
  const secreto: OutlookSecreto = { refresh_token: t.refresh_token };
  return { email, nombre: yo.displayName ?? '', secreto };
}

/** El correo completo, con su texto, imágenes y adjuntos. */
export async function outlookOriginal(s: OutlookSecreto, id: string): Promise<Original> {
  const t = await token({ refresh_token: s.refresh_token, grant_type: 'refresh_token' });
  const r = await fetch(`${GRAPH}/messages/${encodeURIComponent(id)}/$value`, { headers: { Authorization: `Bearer ${t.access_token}` }, cache: 'no-store' });
  if (r.status === 404) throw new Error(YA_NO_ESTA);
  if (!r.ok) throw new Error(`Outlook respondió ${r.status}`);
  return { fuente: Buffer.from(await r.arrayBuffer()), secreto: t.refresh_token && t.refresh_token !== s.refresh_token ? { refresh_token: t.refresh_token } : undefined };
}

type OMsg = {
  id: string; subject?: string; bodyPreview?: string; receivedDateTime: string; isRead?: boolean; hasAttachments?: boolean;
  webLink?: string; inferenceClassification?: 'focused' | 'other'; from?: { emailAddress?: { name?: string; address?: string } };
};

/** Correos nuevos de la bandeja de entrada (Prioritarios y Otros) y cuáles siguen sin leer en los últimos días. */
export async function outlookTraer(s: OutlookSecreto, cursor: Record<string, any>): Promise<Lote> {
  const t = await token({ refresh_token: s.refresh_token, grant_type: 'refresh_token' });
  const acc = t.access_token!;
  const desde = typeof cursor.after === 'string' ? cursor.after : new Date(Date.now() - DIAS_INICIALES * 864e5).toISOString();
  const campos = 'id,subject,bodyPreview,receivedDateTime,isRead,hasAttachments,webLink,inferenceClassification,from';
  const r = await get<{ value: OMsg[] }>(acc, `/mailFolders/inbox/messages?${new URLSearchParams({
    $filter: `receivedDateTime gt ${desde}`, $orderby: 'receivedDateTime desc', $top: String(MAX_POR_CARPETA), $select: campos,
  })}`);
  let tope = desde;
  const correos: Correo[] = r.value.map((m) => {
    if (m.receivedDateTime > tope) tope = m.receivedDateTime;
    return {
      remote_id: m.id, folder: m.inferenceClassification === 'other' ? 'Otros' : 'Prioritarios',
      from_name: m.from?.emailAddress?.name ?? '', from_email: (m.from?.emailAddress?.address ?? '').toLowerCase(),
      subject: m.subject ?? '', snippet: resumen(m.bodyPreview ?? ''), sent_at: new Date(m.receivedDateTime).toISOString(),
      unread: m.isRead === false, has_attachments: !!m.hasAttachments, web_url: m.webLink ?? null,
    };
  });
  const desdeLeido = new Date(Date.now() - DIAS_LEIDO * 864e5).toISOString();
  const sinLeer = await get<{ value: { id: string }[] }>(acc, `/mailFolders/inbox/messages?${new URLSearchParams({
    $filter: `isRead eq false and receivedDateTime ge ${desdeLeido}`, $top: '500', $select: 'id',
  })}`);
  return {
    correos, cursor: { after: tope }, noLeidos: { desde: desdeLeido, ids: sinLeer.value.map((x) => x.id) },
    secreto: t.refresh_token && t.refresh_token !== s.refresh_token ? { refresh_token: t.refresh_token } : undefined,
  };
}
