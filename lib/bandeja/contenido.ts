import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { simpleParser, type AddressObject, type Attachment } from 'mailparser';
import sanitize from 'sanitize-html';
import { cifrar, descifrar } from './cifrado';
import { gmailOriginal } from './gmail';
import { imapOriginal } from './imap';
import { outlookOriginal } from './outlook';
import { zohoOriginal } from './zoho';
import type { Contenido, Original, Proveedor } from './tipos';

/**
 * El correo completo se pide a su cuenta cuando la persona lo abre y no se guarda en Órbita:
 * en la base solo queda lo que hace falta para la lista (ver `Correo`).
 */
const PEDIR: Record<Proveedor, (s: any, remoto: string) => Promise<Original>> = { zoho: zohoOriginal, google: gmailOriginal, microsoft: outlookOriginal, imap: imapOriginal };

async function original(supabase: SupabaseClient, userId: string, id: string): Promise<Buffer> {
  const { data: m } = await supabase.from('mail_messages').select('remote_id, account_id, mail_accounts!inner (provider)').eq('id', id).eq('user_id', userId).maybeSingle();
  if (!m) throw new Error('Ese correo no está en tu bandeja.');
  const { data: llave } = await supabase.rpc('mail_get_secret', { p_account: m.account_id });
  if (!llave) throw new Error('No se encontró la llave de esta cuenta. Quítala y conéctala de nuevo.');
  const proveedor = (m.mail_accounts as unknown as { provider: Proveedor }).provider;
  const r = await PEDIR[proveedor](descifrar(llave), m.remote_id);
  if (r.secreto) await supabase.rpc('mail_save_secret', { p_account: m.account_id, p_secret: cifrar(r.secreto) });
  return r.fuente;
}

const abrir = (fuente: Buffer) => simpleParser(fuente, { keepCidLinks: true, skipHtmlToText: true, skipTextLinks: true });
const personas = (a?: AddressObject | AddressObject[]) => [a ?? []].flat().map((x) => x.text).filter(Boolean).join(', ');
const cidDe = (a: Attachment) => (a.contentId ?? '').replace(/^<|>$/g, '');

function sinPorcentajes(t: string) {
  try { return decodeURIComponent(t); } catch { return t; }
}

function nombreDe(a: Attachment, n: number) {
  if (a.filename) return a.filename;
  if (a.contentType === 'text/calendar') return 'invitacion.ics';
  if (a.contentType === 'message/rfc822') return 'correo.eml';
  return `adjunto-${n + 1}`;
}

export async function leerCorreo(supabase: SupabaseClient, userId: string, id: string): Promise<Contenido> {
  const p = await abrir(await original(supabase, userId, id));
  let html = typeof p.html === 'string' ? limpiar(p.html) : '';
  // Las imágenes que vienen dentro del correo se ponen en su sitio; el resto de archivos se lista como adjuntos.
  const enTexto = new Set<Attachment>();
  const imagenes = new Map(p.attachments.filter((a) => cidDe(a) && /^image\/[\w.+-]+$/.test(a.contentType)).map((a) => [cidDe(a), a]));
  if (imagenes.size) html = html.replace(/cid:([^"'\s)>]+)/gi, (todo, c: string) => {
    const a = imagenes.get(c.replace(/&amp;/g, '&')) ?? imagenes.get(sinPorcentajes(c));
    if (!a) return todo;
    enTexto.add(a);
    return `data:${a.contentType};base64,${a.content.toString('base64')}`;
  });
  const de = personas(p.from), responder = personas(p.replyTo);
  return {
    html: html.trim() ? html : null, texto: (p.text ?? '').trim(),
    para: personas(p.to), cc: personas(p.cc), responder: responder !== de ? responder : '',
    adjuntos: p.attachments.flatMap((a, n) => (enTexto.has(a) ? [] : [{ n, nombre: nombreDe(a, n), tamano: a.size }])),
  };
}

export async function leerAdjunto(supabase: SupabaseClient, userId: string, id: string, n: number) {
  const p = await abrir(await original(supabase, userId, id));
  const a = p.attachments[n];
  return a ? { nombre: nombreDe(a, n), tipo: /^[\w.+-]+\/[\w.+-]+$/.test(a.contentType) ? a.contentType : 'application/octet-stream', datos: a.content } : null;
}

/** «Alto de la pantalla» no tiene sentido en un marco que toma el alto del propio correo. */
const sinAltoDePantalla = (css: string) => css.replace(/(height\s*:\s*)100[dsl]?vh/gi, '$1auto');

/** Lo que devuelve la base para el asistente: dónde está el correo y la llave cifrada de su cuenta. Nunca sale de aquí. */
type Fuente = { proveedor: Proveedor; remoto: string; llave: string; correo: Record<string, unknown> };
const MAX_TEXTO = 30_000;

/** El correo completo como texto, para la IA conectada. Los adjuntos solo se nombran. */
export async function correoParaAsistente(f: Fuente) {
  const { fuente } = await PEDIR[f.proveedor](descifrar(f.llave), f.remoto);
  const p = await abrir(fuente);
  const texto = (typeof p.html === 'string' ? aTexto(p.html) : '') || (p.text ?? '').trim();
  const { resumen: _, ...correo } = f.correo;
  return {
    ...correo, para: personas(p.to), con_copia: personas(p.cc) || null, archivos: p.attachments.map(nombreDe),
    texto: texto.slice(0, MAX_TEXTO), cortado: texto.length > MAX_TEXTO,
  };
}

/** HTML a texto con renglones y las direcciones de los enlaces. */
function aTexto(html: string) {
  const simple = sanitize(html, {
    allowedTags: ['a', 'br', 'p', 'div', 'tr', 'li', 'h1', 'h2', 'h3', 'h4', 'td'], allowedAttributes: { a: ['href'] }, allowedSchemes: ['http', 'https', 'mailto'],
    nonTextTags: ['script', 'style', 'noscript', 'title', 'textarea', 'select', 'option', 'xml', 'svg'],
  });
  return simple.replace(/\s+/g, ' ')
    .replace(/<a href="([^"]*)">(.*?)<\/a>/g, (_, u: string, t: string) => { const v = t.replace(/<[^>]+>/g, '').trim(); return !v || v === u ? v || '' : `${v} (${u})`; })
    .replace(/<li[^>]*>/g, '\n- ').replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/g, '\n').replace(/<\/td>/g, ' ').replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
    .replace(/[\u200b-\u200f\u2060\ufeff\u00ad\u034f]/g, '').replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Imágenes de un punto que solo sirven para avisar al remitente que se abrió el correo. */
function esRastreador(a: Record<string, string>) {
  const chico = (v?: string) => v !== undefined && /^\s*[01](px)?\s*$/.test(v);
  const estilo = (k: string) => a.style?.match(new RegExp(`(?:^|;)\\s*${k}\\s*:\\s*([^;]+)`, 'i'))?.[1].replace(/!important/i, '');
  return (chico(a.width) || chico(estilo('width'))) && (chico(a.height) || chico(estilo('height')));
}

/**
 * El HTML lo escribió otra persona: se quitan programas, formularios y marcos, y se conserva el diseño.
 * Además se muestra en un marco aislado que no ejecuta nada (ver components/correo-cuerpo.tsx).
 */
function limpiar(html: string) {
  // Las hojas de estilo de internet no se cargan.
  const h = html.replace(/<style[\s\S]*?<\/style>/gi, (t) => sinAltoDePantalla(t).replace(/@import[^;<]*;?/gi, ''));
  return sanitize(h, {
    allowedTags: [...sanitize.defaults.allowedTags, 'img', 'center', 'font', 'style', 'map', 'area', 'del', 'ins', 'strike', 'big', 'tt', 'picture'],
    nonTextTags: ['script', 'noscript', 'title', 'textarea', 'select', 'option', 'xml', 'iframe', 'object', 'svg', 'video', 'audio'],
    allowVulnerableTags: true, // solo por <style>, que dentro del marco no afecta a Órbita
    allowedAttributes: {
      '*': ['style', 'class', 'id', 'align', 'valign', 'width', 'height', 'bgcolor', 'background', 'border', 'dir', 'lang', 'title', 'color', 'face', 'size', 'hspace', 'vspace', 'nowrap', 'role'],
      table: ['cellpadding', 'cellspacing'], td: ['colspan', 'rowspan'], th: ['colspan', 'rowspan', 'scope'], ol: ['start', 'type'], li: ['value'],
      a: ['href', 'target', 'rel', 'name'], area: ['href', 'target', 'rel', 'shape', 'coords', 'alt'], map: ['name'], img: ['src', 'alt', 'usemap', 'referrerpolicy'],
    },
    allowedSchemes: ['https', 'http', 'mailto', 'tel'],
    allowedSchemesByTag: { img: ['https', 'cid', 'data'] },
    allowedSchemesAppliedToAttributes: ['href', 'src', 'background'],
    allowProtocolRelative: false,
    parseStyleAttributes: false,
    exclusiveFilter: (f) => f.tag === 'img' && (!/^(https:|cid:|data:image\/)/i.test(f.attribs.src ?? '') || esRastreador(f.attribs)),
    transformTags: {
      '*': (tagName, a) => ({ tagName, attribs: a.style ? { ...a, style: sinAltoDePantalla(a.style) } : a }),
      body: (_, a) => ({ tagName: 'div', attribs: { ...a, style: `${a.bgcolor ? `background-color:${a.bgcolor};` : ''}${a.style ?? ''}` } }),
      a: enlace, area: enlace,
      img: (tagName, a) => ({ tagName, attribs: { ...a, src: (a.src ?? '').trim().replace(/^http:/i, 'https:').replace(/^\/\//, 'https://'), referrerpolicy: 'no-referrer' } }),
    },
  });
}

/** Los enlaces se abren aparte, nunca dentro del marco. Los que saltan a otra parte del mismo correo no funcionan ahí y quedan como texto. */
function enlace(tagName: string, a: Record<string, string>) {
  const { href, ...resto } = a;
  return { tagName, attribs: { ...resto, ...(href && !href.trim().startsWith('#') ? { href: href.trim() } : {}), target: '_blank', rel: 'noopener noreferrer' } };
}
