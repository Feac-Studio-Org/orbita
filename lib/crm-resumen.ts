/** Lo que Mi día muestra de G-gesti CRM. Funciones puras: ni red ni base. El formato es el del «Contrato de conexión» de GGCRM (API v1). */
export type Oportunidad = { id: string; titulo: string; etapa: { nombre: string } | null; valor_menor: string | null; moneda: string; cierre_esperado: string | null };
export type Actividad = { id: string; tipo: string; titulo: string; vence_en: string | null; hecha_en: string | null; oportunidad_id: string | null };

const TZ = 'America/Bogota';
// Monedas sin decimales según ISO 4217. Las demás van en centavos, también el peso colombiano.
const SIN_DECIMALES = new Set(['CLP', 'PYG', 'JPY', 'KRW', 'UYI', 'VND', 'XAF', 'XOF']);

export function dinero(menor: bigint, moneda: string): string {
  const v = Number(menor) / (SIN_DECIMALES.has(moneda) ? 1 : 100);
  return `${moneda === 'COP' ? '$' : `${moneda} `}${v.toLocaleString('es-CO', { maximumFractionDigits: moneda === 'COP' ? 0 : 2 })}`;
}

/** Suma por moneda, de mayor a menor. Nunca mezcla monedas. */
export function totales(lista: Oportunidad[]): string[] {
  const t = new Map<string, bigint>();
  for (const o of lista) if (/^\d+$/.test(o.valor_menor ?? '')) t.set(o.moneda, (t.get(o.moneda) ?? 0n) + BigInt(o.valor_menor!));
  return [...t].filter(([, v]) => v > 0n).sort((a, b) => (a[1] < b[1] ? 1 : -1)).map(([m, v]) => dinero(v, m));
}

export const diaBogota = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(iso));
export const horaBogota = (iso: string) => new Intl.DateTimeFormat('es-CO', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(iso));

/** Las que vencen hoy o ya se vencieron, sin hacer, de la más antigua a la más nueva. */
export function deHoy(lista: Actividad[], hoy: string): (Actividad & { atrasada: boolean })[] {
  return lista.filter((a) => !a.hecha_en && a.vence_en && diaBogota(a.vence_en) <= hoy)
    .sort((a, b) => a.vence_en!.localeCompare(b.vence_en!)).map((a) => ({ ...a, atrasada: diaBogota(a.vence_en!) < hoy }));
}

/** Primero las que tienen fecha de cierre más cercana; después, las de más valor. */
export function porCerrar(lista: Oportunidad[]): Oportunidad[] {
  const valor = (o: Oportunidad) => (/^\d+$/.test(o.valor_menor ?? '') ? BigInt(o.valor_menor!) : 0n);
  return [...lista].sort((a, b) => (a.cierre_esperado ?? '9999').localeCompare(b.cierre_esperado ?? '9999') || (valor(a) < valor(b) ? 1 : valor(a) > valor(b) ? -1 : 0));
}
