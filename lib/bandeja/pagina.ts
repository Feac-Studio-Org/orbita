import 'server-only';

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Página corta que ve el navegador del sistema al terminar una conexión pedida desde la app de escritorio. */
export function paginaNavegador(ok: boolean, mensaje: string) {
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Órbita</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0a090c;color:#f4f2f7;font:16px/1.5 system-ui,sans-serif}
main{max-width:420px;padding:32px;text-align:center}h1{font-size:20px;margin:0 0 8px;color:${ok ? '#9f8fe8' : '#e88f8f'}}p{margin:0;color:#b9b4c2}
</style></head><body><main><h1>${ok ? 'Cuenta conectada' : 'No se conectó'}</h1><p>${esc(mensaje)}</p></main></body></html>`;
  return new Response(html, { status: ok ? 200 : 400, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
