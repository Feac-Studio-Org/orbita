import { NextResponse, type NextRequest } from 'next/server';
import { exchangeCode } from '@/lib/google';
import { zohoConectar } from '@/lib/bandeja/zoho';
import { cifrar } from '@/lib/bandeja/cifrado';
import { guardarCuenta } from '@/lib/bandeja/cuentas';
import { createClient } from '@/lib/supabase/server';
import { origenPublico } from '@/lib/origen';

/** Vuelta de Zoho o de Google después de dar permiso. Guarda la cuenta con su llave cifrada. */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const back = new URL('/bandeja/cuentas', request.url);
  const [proveedor, etiqueta] = (request.cookies.get('b_que')?.value ?? '').split(':');
  const nombre = proveedor === 'google' ? 'Gmail' : 'Zoho Mail';
  const terminar = (k: 'ok' | 'error', m: string) => {
    back.searchParams.set(k, m);
    const r = NextResponse.redirect(back);
    r.cookies.delete({ name: 'b_state', path: '/api/bandeja' });
    r.cookies.delete({ name: 'b_que', path: '/api/bandeja' });
    return r;
  };
  if (url.searchParams.get('error')) return terminar('error', `No se conectó ${nombre}: cancelaste el permiso.`);
  const state = url.searchParams.get('state');
  if (!state || state !== request.cookies.get('b_state')?.value || !proveedor) return terminar('error', 'La conexión venció. Intenta de nuevo.');
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.redirect(new URL('/login', request.url));
  const vuelta = `${origenPublico(request.headers, url.origin)}/api/bandeja/vuelta`;
  const code = url.searchParams.get('code') ?? '';
  try {
    if (proveedor === 'google') {
      const t = await exchangeCode(code, vuelta);
      if (!t.refresh_token) return terminar('error', 'Google no entregó acceso permanente. Quita Órbita en myaccount.google.com/permissions e intenta de nuevo.');
      if (!t.scope.includes('gmail.readonly')) return terminar('error', 'Falta marcar el permiso para leer el correo. Intenta de nuevo y acepta todos los permisos.');
      await guardarCuenta(supabase, data.user.id, 'google', t.email.toLowerCase(), '', etiqueta, cifrar({ refresh_token: t.refresh_token }));
      return terminar('ok', `${t.email} conectada. Los correos aparecen al abrir la Bandeja.`);
    }
    const z = await zohoConectar(code, vuelta, url.searchParams.get('accounts-server'));
    await guardarCuenta(supabase, data.user.id, 'zoho', z.email, '', etiqueta, cifrar(z.secreto));
    return terminar('ok', `${z.email} conectada. Los correos aparecen al abrir la Bandeja.`);
  } catch (e) {
    return terminar('error', (e as Error).message);
  }
}
