import { NextResponse } from 'next/server';
import { sesionApi, SIN_SESION } from '@/lib/sesion-api';
import { sincronizarTodo } from '@/lib/bandeja/sync';

export const maxDuration = 60;

/** La app del celular la llama al abrir la Bandeja o al deslizar para actualizar. */
export async function POST(request: Request) {
  // Solo con la sesión en el encabezado: así otra página no puede provocar revisiones desde el navegador de alguien.
  const s = request.headers.has('authorization') ? await sesionApi(request) : null;
  if (!s) return NextResponse.json({ error: SIN_SESION }, { status: 401 });
  return NextResponse.json(await sincronizarTodo(s.supabase, s.user.id), { headers: { 'Cache-Control': 'private, no-store' } });
}
