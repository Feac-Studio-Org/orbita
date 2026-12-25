import { randomBytes } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { googleConfigured } from '@/lib/google';
import { zohoConfigurado } from '@/lib/bandeja/zoho';
import { bandejaConfigurada } from '@/lib/bandeja/cifrado';
import { ETIQUETAS } from '@/lib/bandeja/tipos';
import { oauthConfigurado, proveedorOAuth, PUEDE_ENVIAR, urlPermiso } from '@/lib/bandeja/oauth';
import { createClient } from '@/lib/supabase/server';
import { origenPublico } from '@/lib/origen';

/** Empieza la conexión de una cuenta de correo: /api/bandeja/conectar?proveedor=zoho|google|microsoft&etiqueta=trabajo. Con enviar=1 pide además permiso para enviar. */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const proveedor = proveedorOAuth(q.get('proveedor'));
  const etiqueta = ETIQUETAS.some(([k]) => k === q.get('etiqueta')) ? q.get('etiqueta')! : 'personal';
  const enviar = q.get('enviar') === '1' && PUEDE_ENVIAR(proveedor);
  const back = new URL('/bandeja/cuentas', request.url);
  const fail = (m: string) => { back.searchParams.set('error', m); return NextResponse.redirect(back); };
  if (!bandejaConfigurada()) return fail('Falta configurar BANDEJA_CLAVE en el servidor.');
  if (proveedor === 'zoho' && !zohoConfigurado()) return fail('Falta configurar la conexión con Zoho en el servidor (ZOHO_CLIENT_ID y ZOHO_CLIENT_SECRET).');
  if (proveedor === 'google' && !googleConfigured()) return fail('Falta configurar la conexión con Google en el servidor.');
  if (proveedor === 'microsoft' && !oauthConfigurado('microsoft')) return fail('Falta configurar la conexión con Microsoft en el servidor (MICROSOFT_CLIENT_ID y MICROSOFT_CLIENT_SECRET).');
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.redirect(new URL('/login', request.url));
  const state = randomBytes(24).toString('hex');
  const vuelta = `${origenPublico(request.headers, request.nextUrl.origin)}/api/bandeja/vuelta`;
  const res = NextResponse.redirect(urlPermiso(proveedor, vuelta, state, enviar));
  const opts = { httpOnly: true, secure: true, sameSite: 'lax' as const, maxAge: 600, path: '/api/bandeja' };
  res.cookies.set('b_state', state, opts);
  res.cookies.set('b_que', `${proveedor}:${etiqueta}:${enviar ? 'enviar' : ''}`, opts);
  res.cookies.delete({ name: 'b_pase', path: '/api/bandeja' }); // por si quedó uno de una conexión desde la app
  return res;
}
