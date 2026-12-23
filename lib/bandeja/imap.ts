import 'server-only';
import { ImapFlow, type MessageStructureObject } from 'imapflow';
import { simpleParser } from 'mailparser';
import { DIAS_INICIALES, DIAS_LEIDO, MAX_POR_CARPETA, resumen, YA_NO_ESTA, type Correo, type Lote, type Original } from './tipos';

/** Cualquier otra cuenta (la de la universidad, Yahoo, iCloud…) por IMAP, con contraseña de aplicación. Solo lectura. */
export type ImapSecreto = { host: string; port: number; user: string; pass: string };

const SERVIDORES: [RegExp, string][] = [
  [/@(gmail|googlemail)\.com$/, 'imap.gmail.com'],
  [/@(outlook|hotmail|live|msn)\.[a-z.]+$/, 'outlook.office365.com'],
  [/@yahoo\.[a-z.]+$/, 'imap.mail.yahoo.com'],
  [/@(icloud|me|mac)\.com$/, 'imap.mail.me.com'],
  [/@zoho(mail)?\.[a-z.]+$/, 'imap.zoho.com'],
];

/** Servidor IMAP probable según el dominio del correo. Si no se conoce, se usa imap.<dominio>. */
export function adivinarServidor(email: string) {
  const e = email.toLowerCase();
  return SERVIDORES.find(([r]) => r.test(e))?.[1] ?? `imap.${e.split('@')[1] ?? ''}`;
}

function cliente(s: ImapSecreto) {
  const c = new ImapFlow({ host: s.host, port: s.port, secure: s.port === 993, auth: { user: s.user, pass: s.pass }, logger: false, socketTimeout: 30000 });
  // Sin esto, un error de red después de terminar tumbaría el proceso del servidor.
  c.on('error', () => {});
  return c;
}

/** Revisa que el servidor acepte el usuario y la contraseña antes de guardarlos. */
export async function imapProbar(s: ImapSecreto) {
  const c = cliente(s);
  try {
    await c.connect();
  } catch (e) {
    c.close();
    const m = (e as { authenticationFailed?: boolean; message?: string });
    throw new Error(m.authenticationFailed ? 'El servidor rechazó el usuario o la contraseña. Usa una contraseña de aplicación.' : `No se pudo conectar a ${s.host}: ${m.message ?? 'error desconocido'}`);
  }
  await c.logout().catch(() => {});
}

async function entrar(s: ImapSecreto) {
  const c = cliente(s);
  try {
    await c.connect();
    return c;
  } catch (e) {
    c.close();
    throw new Error((e as { authenticationFailed?: boolean }).authenticationFailed ? 'El servidor rechazó la contraseña. Quita la cuenta y conéctala con una contraseña de aplicación nueva.' : `No se pudo conectar a ${s.host}.`);
  }
}

/** El correo completo, con su texto, imágenes y adjuntos. No lo marca como leído. */
export async function imapOriginal(s: ImapSecreto, remoto: string): Promise<Original> {
  const [, buzon, version, uid] = remoto.match(/^(.*):(\d+):(\d+)$/) ?? [];
  if (!uid) throw new Error(YA_NO_ESTA);
  const c = await entrar(s);
  try {
    const lock = await c.getMailboxLock(buzon, { readOnly: true });
    try {
      if (!c.mailbox || String(c.mailbox.uidValidity) !== version) throw new Error(YA_NO_ESTA);
      const m = await c.fetchOne(uid, { source: true }, { uid: true });
      if (!m || !m.source) throw new Error(YA_NO_ESTA);
      return { fuente: m.source };
    } finally {
      lock.release();
    }
  } finally {
    await c.logout().catch(() => {});
  }
}

/** Correos más grandes que esto (por lo general, con adjuntos pesados) se guardan sin el inicio del texto. */
const TAMANO_TEXTO = 400_000;

const OMITIR = new Set(['\\Sent', '\\Drafts', '\\Trash', '\\Junk', '\\All', '\\Archive', '\\Flagged']);

function conAdjuntos(b?: MessageStructureObject): boolean {
  if (!b) return false;
  if (b.disposition === 'attachment') return true;
  return (b.childNodes ?? []).some(conAdjuntos);
}

export async function imapTraer(s: ImapSecreto, cursor: Record<string, any>): Promise<Lote> {
  const c = await entrar(s);
  const correos: Correo[] = [];
  const nuevo: Record<string, { v: string; u: number }> = {};
  const noLeidos: string[] = [];
  const desdeLeido = new Date(Date.now() - DIAS_LEIDO * 864e5);
  try {
    const buzones = (await c.list()).filter((b) => !b.flags.has('\\Noselect') && !OMITIR.has(b.specialUse ?? '')).slice(0, 12);
    for (const b of buzones) {
      const lock = await c.getMailboxLock(b.path, { readOnly: true });
      try {
        const box = c.mailbox;
        if (!box) continue;
        const v = String(box.uidValidity);
        const prev = cursor[b.path] as { v: string; u: number } | undefined;
        const ultimo = prev?.v === v ? prev.u : 0;
        let uids: number[];
        if (ultimo) uids = ((await c.search({ uid: `${ultimo + 1}:*` }, { uid: true })) || []).filter((u) => u > ultimo);
        else uids = (await c.search({ since: new Date(Date.now() - DIAS_INICIALES * 864e5) }, { uid: true })) || [];
        uids = uids.sort((a, b2) => a - b2).slice(-MAX_POR_CARPETA);
        let tope = ultimo;
        const carpeta = b.specialUse === '\\Inbox' || b.path.toUpperCase() === 'INBOX' ? 'Bandeja principal' : b.name;
        if (uids.length) {
          // Primero los datos y el tamaño; el texto solo se descarga de los correos livianos (los pesados quedan sin resumen).
          const metas = [];
          for await (const m of c.fetch(uids.join(','), { uid: true, envelope: true, flags: true, bodyStructure: true, internalDate: true, size: true }, { uid: true })) metas.push(m);
          const livianos = metas.filter((m) => (m.size ?? 0) <= TAMANO_TEXTO).map((m) => m.uid);
          const fuentes = new Map<number, Buffer>();
          if (livianos.length) for await (const m of c.fetch(livianos.join(','), { uid: true, source: true }, { uid: true })) if (m.source) fuentes.set(m.uid, m.source);
          for (const m of metas) {
            tope = Math.max(tope, m.uid);
            let texto = '';
            const fuente = fuentes.get(m.uid);
            if (fuente) try {
              const p = await simpleParser(fuente, { skipImageLinks: true, skipTextLinks: true });
              texto = p.text || (typeof p.html === 'string' ? p.html.replace(/<[^>]+>/g, ' ') : '');
            } catch {}
            const de = m.envelope?.from?.[0];
            const fecha = m.internalDate ? new Date(m.internalDate) : m.envelope?.date ?? new Date();
            correos.push({
              remote_id: `${b.path}:${v}:${m.uid}`, folder: carpeta,
              from_name: de?.name ?? '', from_email: (de?.address ?? '').toLowerCase(), subject: m.envelope?.subject ?? '',
              snippet: resumen(texto), sent_at: new Date(fecha).toISOString(), unread: !m.flags?.has('\\Seen'),
              has_attachments: conAdjuntos(m.bodyStructure), web_url: null,
            });
          }
        }
        // Se avanza hasta el último que existe, para no traer después los viejos que se omitieron por fecha.
        nuevo[b.path] = { v, u: Math.max(tope, box.uidNext ? box.uidNext - 1 : 0) };
        const sin = (await c.search({ seen: false, since: desdeLeido }, { uid: true })) || [];
        noLeidos.push(...sin.map((u) => `${b.path}:${v}:${u}`));
      } finally {
        lock.release();
      }
    }
  } finally {
    await c.logout().catch(() => {});
  }
  return { correos, cursor: nuevo, noLeidos: { desde: desdeLeido.toISOString(), ids: noLeidos } };
}
