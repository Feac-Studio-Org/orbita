import 'server-only';
import { authUrl, googleConfigured } from '@/lib/google';
import { GMAIL_ENVIO, GMAIL_SCOPES } from './gmail';
import { outlookAuthUrl, outlookConfigurado } from './outlook';
import { zohoAuthUrl, zohoConfigurado } from './zoho';

/** Proveedores que se conectan con permiso (OAuth). IMAP va aparte, con contraseña de aplicación. */
export type ProveedorOAuth = 'zoho' | 'google' | 'microsoft';
export const NOMBRE_OAUTH: Record<ProveedorOAuth, string> = { zoho: 'Zoho Mail', google: 'Gmail', microsoft: 'Outlook' };

/** Proveedores a los que se les puede pedir permiso para enviar. Qué cuenta envía lo decide PUEDE_ENVIAR (tipos.ts). */
export const PIDE_ENVIO = (p: string) => p === 'zoho';

export const proveedorOAuth = (v: string | null | undefined): ProveedorOAuth => (v === 'google' || v === 'microsoft' ? v : 'zoho');

export function oauthConfigurado(p: ProveedorOAuth) {
  return p === 'google' ? googleConfigured() : p === 'microsoft' ? outlookConfigurado() : zohoConfigurado();
}

/** Página del proveedor donde la persona escoge la cuenta y da permiso. */
export function urlPermiso(p: ProveedorOAuth, vuelta: string, state: string, enviar = false) {
  return p === 'google' ? authUrl(vuelta, state, enviar ? [...GMAIL_SCOPES, GMAIL_ENVIO] : GMAIL_SCOPES) : p === 'microsoft' ? outlookAuthUrl(vuelta, state) : zohoAuthUrl(vuelta, state, enviar);
}
