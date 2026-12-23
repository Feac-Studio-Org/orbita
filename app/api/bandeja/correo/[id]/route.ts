import { NextResponse } from 'next/server';
import { sesionApi, SIN_SESION } from '@/lib/sesion-api';
import { leerCorreo } from '@/lib/bandeja/contenido';

/** El correo completo, pedido a su cuenta en este momento. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const headers = { 'Cache-Control': 'private, no-store' };
  const s = await sesionApi(request);
  if (!s) return NextResponse.json({ error: SIN_SESION }, { status: 401, headers });
  try {
    return NextResponse.json(await leerCorreo(s.supabase, s.user.id, id), { headers });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message.slice(0, 300) }, { status: 502, headers });
  }
}
