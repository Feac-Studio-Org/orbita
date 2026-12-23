import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/supabase/server';
import { leerCorreo } from '@/lib/bandeja/contenido';

/** El correo completo, pedido a su cuenta en este momento. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user } = await requireUser();
  const headers = { 'Cache-Control': 'private, no-store' };
  try {
    return NextResponse.json(await leerCorreo(supabase, user.id, id), { headers });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message.slice(0, 300) }, { status: 502, headers });
  }
}
