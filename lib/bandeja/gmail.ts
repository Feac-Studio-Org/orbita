import 'server-only';
import { accessToken } from '@/lib/google';
import { DIAS_INICIALES, DIAS_LEIDO, MAX_POR_CARPETA, resumen, YA_NO_ESTA, type Correo, type Lote, type Original } from './tipos';

/** Gmail con el mismo cliente de Google de Órbita. Solo lectura. */
export const GMAIL_SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/gmail.readonly'];
const API = 'https://gmail.googleapis.com/gmail/v1/users/me';

export type GmailSecreto = { refresh_token: string };

type GMsg = {
  id: string; snippet?: string; labelIds?: string[]; internalDate: string;
  payload?: { mimeType?: string; headers?: { name: string; value: string }[] };
};

const CATEGORIA: [string, string][] = [['CATEGORY_PROMOTIONS', 'Promociones'], ['CATEGORY_SOCIAL', 'Social'], ['CATEGORY_UPDATES', 'Notificaciones'], ['CATEGORY_FORUMS', 'Foros']];

async function get<T>(token: string, path: string): Promise<T> {
  const r = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  if (r.status === 404) throw new Error(YA_NO_ESTA);
  if (!r.ok) throw new Error(`Gmail respondió ${r.status}`);
  return (await r.json()) as T;
}

// Accesos vigentes (duran una hora) mientras el servidor siga despierto: abrir varios correos seguidos no pide uno cada vez.
const accesos = new Map<string, { token: string; vence: number }>();
async function acceso(s: GmailSecreto) {
  const ya = accesos.get(s.refresh_token);
  if (ya && ya.vence > Date.now()) return ya.token;
  const token = await accessToken(s.refresh_token);
  if (!token) throw new Error('Google ya no da acceso a esta cuenta. Quítala y conéctala de nuevo.');
  accesos.set(s.refresh_token, { token, vence: Date.now() + 45 * 60_000 });
  return token;
}

/** El correo completo, con su texto, imágenes y adjuntos. */
export async function gmailOriginal(s: GmailSecreto, id: string): Promise<Original> {
  const m = await get<{ raw: string }>(await acceso(s), `/messages/${encodeURIComponent(id)}?format=raw`);
  return { fuente: Buffer.from(m.raw, 'base64url') };
}

async function ids(token: string, q: string, max: number) {
  const r = await get<{ messages?: { id: string }[] }>(token, `/messages?${new URLSearchParams({ q, maxResults: String(max) })}`);
  return (r.messages ?? []).map((m) => m.id);
}

/** Separa "Nombre <correo>" en sus dos partes. */
export function partirRemitente(v: string) {
  const m = v.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  return m ? { nombre: m[1].trim(), email: m[2].trim().toLowerCase() } : { nombre: '', email: v.trim().toLowerCase() };
}

export async function gmailTraer(s: GmailSecreto, email: string, cursor: Record<string, any>): Promise<Lote> {
  const token = await accessToken(s.refresh_token);
  if (!token) throw new Error('Google ya no da acceso a esta cuenta. Quítala y conéctala de nuevo.');
  const desde = Number(cursor.after ?? Math.floor((Date.now() - DIAS_INICIALES * 864e5) / 1000));
  const nuevos = await ids(token, `in:inbox after:${desde}`, MAX_POR_CARPETA);
  const correos: Correo[] = [];
  let tope = desde;
  for (let i = 0; i < nuevos.length; i += 10) {
    const grupo = await Promise.all(nuevos.slice(i, i + 10).map((id) =>
      get<GMsg>(token, `/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`)));
    for (const m of grupo) {
      const h = (n: string) => m.payload?.headers?.find((x) => x.name.toLowerCase() === n)?.value ?? '';
      const de = partirRemitente(h('from'));
      const segundos = Math.floor(Number(m.internalDate) / 1000);
      tope = Math.max(tope, segundos);
      correos.push({
        remote_id: m.id, folder: CATEGORIA.find(([l]) => m.labelIds?.includes(l))?.[1] ?? 'Recibidos',
        from_name: de.nombre, from_email: de.email, subject: h('subject'), snippet: resumen(decodeEntities(m.snippet ?? '')),
        sent_at: new Date(Number(m.internalDate)).toISOString(), unread: !!m.labelIds?.includes('UNREAD'),
        has_attachments: m.payload?.mimeType === 'multipart/mixed',
        web_url: `https://mail.google.com/mail/?authuser=${encodeURIComponent(email)}#all/${m.id}`,
      });
    }
  }
  const desdeLeido = new Date(Date.now() - DIAS_LEIDO * 864e5);
  const sinLeer = await ids(token, `in:inbox is:unread newer_than:${DIAS_LEIDO}d`, 500);
  // Gmail filtra "after" por segundos completos: se avanza uno para no repetir el último.
  return { correos, cursor: { after: tope === desde ? desde : tope + 1 }, noLeidos: { desde: desdeLeido.toISOString(), ids: sinLeer } };
}

function decodeEntities(t: string) {
  return t.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}
