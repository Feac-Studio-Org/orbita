import 'server-only';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/** Las llaves de las cuentas de correo se guardan cifradas con BANDEJA_CLAVE (32 bytes en base64), que solo tiene el servidor. */
function clave() {
  const k = Buffer.from(process.env.BANDEJA_CLAVE ?? '', 'base64');
  if (k.length !== 32) throw new Error('Falta configurar BANDEJA_CLAVE en el servidor.');
  return k;
}

export function bandejaConfigurada() {
  return Buffer.from(process.env.BANDEJA_CLAVE ?? '', 'base64').length === 32;
}

export function cifrar(datos: unknown): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', clave(), iv);
  const enc = Buffer.concat([c.update(JSON.stringify(datos), 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), enc.toString('base64')].join('.');
}

export function descifrar<T>(texto: string): T {
  const [v, iv, tag, enc] = texto.split('.');
  if (v !== 'v1') throw new Error('Formato de llave desconocido.');
  const d = createDecipheriv('aes-256-gcm', clave(), Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(enc, 'base64')), d.final()]).toString('utf8')) as T;
}
