import { randomBytes } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { authUrl } from '@/lib/google';
import { GMAIL_SCOPES } from '@/lib/bandeja/gmail';
import { zohoAuthUrl } from '@/lib/bandeja/zoho';
import { origenPublico } from '@/lib/origen';
import { paginaNavegador } from '@/lib/bandeja/pagina';

/**
 * La app de escritorio abre esto en el navegador del sistema con un pase de un solo uso.
 * No necesita sesión de Órbita: el pase dice de quién es la cuenta. Sigue a Google o Zoho, donde ya están abiertas las cuentas.
 */
export async function GET(request: NextRequest) {
  const pase = request.nextUrl.searchParams.get('pase') ?? '';
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data } = pase ? await supabase.rpc('bandeja_pase_ver', { p_pase: pase }) : { data: null };
  const que = data as { proveedor: 'zoho' | 'google'; etiqueta: string } | null;
  if (!que) return paginaNavegador(false, 'La conexión venció. Vuelve a Órbita y toca Conectar otra vez.');
  const state = randomBytes(24).toString('hex');
  const vuelta = `${origenPublico(request.headers, request.nextUrl.origin)}/api/bandeja/vuelta`;
  const res = NextResponse.redirect(que.proveedor === 'google' ? authUrl(vuelta, state, GMAIL_SCOPES) : zohoAuthUrl(vuelta, state));
  const opts = { httpOnly: true, secure: true, sameSite: 'lax' as const, maxAge: 600, path: '/api/bandeja' };
  res.cookies.set('b_state', state, opts);
  res.cookies.set('b_que', `${que.proveedor}:${que.etiqueta}`, opts);
  res.cookies.set('b_pase', pase, opts);
  return res;
}
