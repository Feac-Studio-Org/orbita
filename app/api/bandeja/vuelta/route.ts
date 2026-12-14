import { NextResponse, type NextRequest } from 'next/server';
import { exchangeCode } from '@/lib/google';
import { zohoConectar } from '@/lib/bandeja/zoho';
import { cifrar } from '@/lib/bandeja/cifrado';
import { guardarCuenta } from '@/lib/bandeja/cuentas';
import { createClient } from '@/lib/supabase/server';
import { createClient as clientePublico } from '@supabase/supabase-js';
import { paginaNavegador } from '@/lib/bandeja/pagina';
import { origenPublico } from '@/lib/origen';

/** Vuelta de Zoho o de Google después de dar permiso. Guarda la cuenta con su llave cifrada. */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const back = new URL('/bandeja/cuentas', request.url);
  const [proveedor, etiqueta] = (request.cookies.get('b_que')?.value ?? '').split(':');
  const nombre = proveedor === 'google' ? 'Gmail' : 'Zoho Mail';
  const terminar = (k: 'ok' | 'error', m: string) => {
    if (request.cookies.get('b_pase')) return limpiar(paginaNavegador(false, `${m} Vuelve a Órbita y toca Conectar otra vez.`));
    back.searchParams.set(k, m);
    const r = NextResponse.redirect(back);
    r.cookies.delete({ name: 'b_state', path: '/api/bandeja' });
    r.cookies.delete({ name: 'b_que', path: '/api/bandeja' });
    return r;
  };
  if (url.searchParams.get('error')) return terminar('error', `No se conectó ${nombre}: cancelaste el permiso.`);
  const state = url.searchParams.get('state');
  if (!state || state !== request.cookies.get('b_state')?.value || !proveedor) return terminar('error', 'La conexión venció. Intenta de nuevo.');
  const pase = request.cookies.get('b_pase')?.value;
  if (pase) return conPase(request, pase, proveedor === 'google' ? 'google' : 'zoho');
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

function limpiar(r: Response) {
  for (const n of ['b_state', 'b_que', 'b_pase']) r.headers.append('Set-Cookie', `${n}=; Path=/api/bandeja; Max-Age=0; HttpOnly; Secure; SameSite=Lax`);
  return r;
}

/** Conexión pedida desde la app de escritorio y hecha en el navegador del sistema: sin sesión de Órbita, con el pase. */
async function conPase(request: NextRequest, pase: string, proveedor: 'google' | 'zoho') {
  const url = request.nextUrl;
  const fin = (ok: boolean, m: string) => limpiar(paginaNavegador(ok, ok ? `${m} Ya puedes cerrar esta pestaña y volver a Órbita: los correos llegan en unos minutos.` : m));
  const supabase = clientePublico(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const vuelta = `${origenPublico(request.headers, url.origin)}/api/bandeja/vuelta`;
  const code = url.searchParams.get('code') ?? '';
  try {
    let email: string, secreto: string;
    if (proveedor === 'google') {
      const t = await exchangeCode(code, vuelta);
      if (!t.refresh_token) return fin(false, 'Google no entregó acceso permanente. Quita Órbita en myaccount.google.com/permissions e intenta de nuevo.');
      if (!t.scope.includes('gmail.readonly')) return fin(false, 'Falta marcar el permiso para leer el correo. Intenta de nuevo y acepta todos los permisos.');
      email = t.email; secreto = cifrar({ refresh_token: t.refresh_token });
    } else {
      const z = await zohoConectar(code, vuelta, url.searchParams.get('accounts-server'));
      email = z.email; secreto = cifrar(z.secreto);
    }
    const { data, error } = await supabase.rpc('bandeja_pase_cuenta', { p_pase: pase, p_proveedor: proveedor, p_email: email, p_secret: secreto });
    if (error) return fin(false, error.message);
    return fin(true, `${data as string} quedó conectada a Órbita.`);
  } catch (e) {
    return fin(false, (e as Error).message);
  }
}
