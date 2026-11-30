import { enviar, mensaje, verificarAviso } from '@/lib/correos';

export const runtime = 'nodejs';

/** Avisos de otras apps del estudio (hoy, G-Gesti: suscripción por vencer o vencida). Salen por el mismo SMTP. */
export async function POST(request: Request) {
  if (!verificarAviso(request.headers.get('authorization'))) return new Response('no autorizado', { status: 401 });
  const { para, asunto, texto, html, app } = (await request.json()) as Record<string, string>;
  if (!para || !asunto || !html) return new Response('faltan datos', { status: 400 });
  const e = process.env as Record<string, string>;
  const correo = e.CORREO_DESDE.match(/<([^>]+)>/)?.[1] ?? e.CORREO_DESDE;
  const encabezado = app ? `${app} <${correo}>` : e.CORREO_DESDE;
  const datos = mensaje({ de: encabezado, para, asunto, texto: texto ?? asunto, html });
  try {
    await enviar({ host: e.SMTP_HOST, port: Number(e.SMTP_PORT), user: e.SMTP_USER, pass: e.SMTP_PASS, de: e.CORREO_DESDE, para, datos });
    return new Response('ok');
  } catch (err) {
    console.error('aviso:', (err as Error).message);
    return new Response('error', { status: 502 });
  }
}
