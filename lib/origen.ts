// Órbita se sirve también en orbita.feac.app a través de un worker de Cloudflare que
// reenvía a Vercel y avisa el dominio público en la cabecera x-orbita-host.
// Solo se aceptan dominios de esta lista, para que nadie pueda inyectar otro origen.
const PERMITIDOS = ['orbita.feac.app'];

export function origenPublico(h: Headers, porDefecto: string): string {
  const x = h.get('x-orbita-host');
  return x && PERMITIDOS.includes(x) ? `https://${x}` : porDefecto;
}
