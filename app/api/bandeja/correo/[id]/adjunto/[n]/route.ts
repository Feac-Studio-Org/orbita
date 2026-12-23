import { requireUser } from '@/lib/supabase/server';
import { leerAdjunto } from '@/lib/bandeja/contenido';

/** Descarga un adjunto. Siempre como archivo: nunca se abre dentro de Órbita. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string; n: string }> }) {
  const { id, n } = await params;
  const { supabase, user } = await requireUser();
  const texto = (t: string, status: number) => new Response(t, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'private, no-store' } });
  try {
    const a = await leerAdjunto(supabase, user.id, id, Number(n));
    if (!a) return texto('Ese adjunto no existe.', 404);
    const nombre = encodeURIComponent(a.nombre).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
    // En partes, para que también pasen los archivos grandes.
    return new Response(new Blob([new Uint8Array(a.datos)]).stream(), {
      headers: {
        'Content-Type': a.tipo, 'Content-Length': String(a.datos.length), 'Content-Disposition': `attachment; filename="${a.nombre.replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${nombre}`,
        'Cache-Control': 'private, no-store', 'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    });
  } catch (e) {
    return texto((e as Error).message, 502);
  }
}
