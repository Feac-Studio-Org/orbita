import 'server-only';
import { createClient as crearCliente } from '@supabase/supabase-js';
import { requireUser, SUPABASE_KEY, SUPABASE_URL } from '@/lib/supabase/server';

/** Sesión de una petición: la del navegador o, en la app del celular, la que manda en el encabezado. Null si la del encabezado no vale. */
export async function sesionApi(request: Request) {
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return requireUser();
  const supabase = crearCliente(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data } = await supabase.auth.getClaims(token).catch(() => ({ data: null }));
  return data?.claims.role === 'authenticated' ? { supabase, user: { id: data.claims.sub, email: data.claims.email } } : null;
}

export const SIN_SESION = 'Tu sesión se cerró. Vuelve a entrar.';
