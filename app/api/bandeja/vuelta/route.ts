import { NextResponse, type NextRequest } from 'next/server';
import { createClient as clientePublico } from '@supabase/supabase-js';
import { exchangeCode } from '@/lib/google';
import { zohoConectar } from '@/lib/bandeja/zoho';
import { outlookConectar } from '@/lib/bandeja/outlook';
import { cifrar } from '@/lib/bandeja/cifrado';
import { guardarCuenta } from '@/lib/bandeja/cuentas';
import { PUEDE_ENVIAR } from '@/lib/bandeja/tipos';
import { GMAIL_ENVIO } from '@/lib/bandeja/gmail';
import { NOMBRE_OAUTH, proveedorOAuth, type ProveedorOAuth } from '@/lib/bandeja/oauth';
import { paginaNavegador } from '@/lib/bandeja/pagina';
import { createClient } from '@/lib/supabase/server';
import { origenPublico } from '@/lib/origen';

/** Cambia el código de la vuelta por la cuenta: su correo y la llave cifrada. Los errores ya vienen en palabras para la persona. */
async function obtenerCuenta(proveedor: ProveedorOAuth, request: NextRequest, enviar: boolean): Promise<{ email: string; secreto: string; envia: boolean }> {
  const url = request.nextUrl;
  const vuelta = `${origenPublico(request.headers, url.origin)}/api/bandeja/vuelta`;
  const code = url.searchParams.get('code') ?? '';
  if (proveedor === 'google') {
    const t = await exchangeCode(code, vuelta);
    if (!t.refresh_token) throw new Error('Google no entregó acceso permanente. Quita Órbita en myaccount.google.com/permissions e intenta de nuevo.');
    if (!t.scope.includes('gmail.readonly')) throw new Error('Falta marcar el permiso para leer el correo. Intenta de nuevo y acepta todos los permisos.');
    // Google deja desmarcar permisos uno por uno: cuenta lo que de verdad se aceptó.
    const envia = t.scope.split(' ').includes(GMAIL_ENVIO) && PUEDE_ENVIAR({ provider: 'google', email: t.email });
    if (enviar && !envia) throw new Error('Falta marcar el permiso para enviar. Intenta de nuevo y acepta todos los permisos.');
    return { email: t.email.toLowerCase(), secreto: cifrar({ refresh_token: t.refresh_token }), envia };
  }
  if (proveedor === 'microsoft') {
    const o = await outlookConectar(code, vuelta);
    return { email: o.email, secreto: cifrar(o.secreto), envia: false };
  }
  const z = await zohoConectar(code, vuelta, url.searchParams.get('accounts-server'));
  return { email: z.email, secreto: cifrar(z.secreto), envia: enviar && PUEDE_ENVIAR({ provider: 'zoho', email: z.email }) };
}

/** Vuelta de Zoho, Google o Microsoft después de dar permiso. Guarda la cuenta con su llave cifrada. */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const back = new URL('/bandeja/cuentas', request.url);
  const [que, etiqueta, envio] = (request.cookies.get('b_que')?.value ?? '').split(':');
  const proveedor = proveedorOAuth(que);
  const pase = request.cookies.get('b_pase')?.value;
  const terminar = (k: 'ok' | 'error', m: string) => {
    if (pase) return limpiar(paginaNavegador(k === 'ok', k === 'ok' ? `${m} Ya puedes cerrar esta pestaña y volver a Órbita: los correos llegan en unos minutos.` : `${m} Vuelve a Órbita y toca Conectar otra vez.`));
    back.searchParams.set(k, m);
    return limpiar(NextResponse.redirect(back));
  };
  if (url.searchParams.get('error')) return terminar('error', `No se conectó ${NOMBRE_OAUTH[proveedor]}: cancelaste el permiso.`);
  const state = url.searchParams.get('state');
  if (!state || state !== request.cookies.get('b_state')?.value || !que) return terminar('error', 'La conexión venció.');

  // Desde la app de escritorio, en el navegador del sistema: sin sesión de Órbita, con el pase de un solo uso.
  if (pase) {
    try {
      const c = await obtenerCuenta(proveedor, request, envio === 'enviar');
      const supabase = clientePublico(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
      const { data, error } = await supabase.rpc('bandeja_pase_cuenta', { p_pase: pase, p_proveedor: proveedor, p_email: c.email, p_secret: c.secreto, p_enviar: c.envia });
      if (error) return terminar('error', error.message);
      return terminar('ok', `${data as string} quedó conectada a Órbita.`);
    } catch (e) {
      return terminar('error', (e as Error).message);
    }
  }

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.redirect(new URL('/login', request.url));
  try {
    const c = await obtenerCuenta(proveedor, request, envio === 'enviar');
    await guardarCuenta(supabase, data.user.id, proveedor, c.email, '', etiqueta, c.secreto, c.envia);
    return terminar('ok', c.envia ? `${c.email} ya puede enviar desde Órbita.` : `${c.email} conectada. Los correos aparecen al abrir la Bandeja.`);
  } catch (e) {
    return terminar('error', (e as Error).message);
  }
}

function limpiar<R extends Response>(r: R) {
  for (const n of ['b_state', 'b_que', 'b_pase']) r.headers.append('Set-Cookie', `${n}=; Path=/api/bandeja; Max-Age=0; HttpOnly; Secure; SameSite=Lax`);
  return r;
}
