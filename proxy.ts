import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

const PUBLIC = ['/login', '/auth', '/api/mcp', '/api/google/callback', '/api/bandeja/vuelta', '/api/bandeja/navegador', '/descargas', '/descargar', '/.well-known', '/api/oauth', '/api/ice', '/bienvenida', '/sw.js', '/api/correos', '/api/bandeja/cron', '/api/bandeja/correo', '/api/bandeja/revisar', '/privacidad', '/terminos'];

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  // Verifica la firma de la sesión aquí mismo (y la renueva si venció), sin un viaje al servidor de cuentas por cada clic.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;
  const path = request.nextUrl.pathname;
  // La app de computador abre directo en el inicio de sesión: nada de presentación ni de "descarga la app".
  const desktop = /OrbitaDesktop/.test(request.headers.get('user-agent') ?? '');
  if (desktop && (path.startsWith('/bienvenida') || path.startsWith('/descargar'))) {
    const url = request.nextUrl.clone();
    url.pathname = user ? '/' : '/login';
    url.search = '';
    return NextResponse.redirect(url);
  }
  if (!user && path === '/') {
    const url = request.nextUrl.clone();
    if (desktop) { url.pathname = '/login'; return NextResponse.redirect(url); }
    url.pathname = '/bienvenida';
    return NextResponse.rewrite(url);
  }
  if (!user && !PUBLIC.some((p) => path.startsWith(p))) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    if (path !== '/') url.searchParams.set('next', path + request.nextUrl.search);
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|icon.png|apple-icon.png|logo.png|icon-192.png|icon-512.png|manifest.webmanifest).*)'],
};
