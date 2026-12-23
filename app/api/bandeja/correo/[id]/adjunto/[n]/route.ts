import { sesionApi, SIN_SESION } from '@/lib/sesion-api';
import { leerAdjunto } from '@/lib/bandeja/contenido';

/** Descarga un adjunto. Siempre como archivo: nunca se abre dentro de Órbita. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string; n: string }> }) {
  const { id, n } = await params;
  const texto = (t: string, status: number) => new Response(t, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'private, no-store' } });
  const s = await sesionApi(request);
  if (!s) return texto(SIN_SESION, 401);
  try {
    const a = await leerAdjunto(s.supabase, s.user.id, id, Number(n));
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
