/* Cálculos de Finanzas: cuándo cae cada ingreso o gasto y cómo se agrupa por semana, mes o año. */
import { MES, addDays, isoWeekday, todayISO } from './format';

export type Entry = {
  id: string; kind: 'expense' | 'income'; concept: string; amount: number; currency: string;
  period: 'once' | 'monthly' | 'yearly'; status: 'paid' | 'pending' | 'active' | 'cancelled';
  charge_day: number | null; next_charge: string | null; occurred_on: string | null; ends_on: string | null; created_at: string;
  project_id: string | null; note: string;
};
export type Goal = { id: string; name: string; target: number; currency: string; due_on: string | null; note: string; done: boolean; created_at: string };
export type Move = { id: string; goal_id: string; amount: number; occurred_on: string; note: string; created_at: string };
export type Balance = { currency: string; amount: number; as_of: string; set_at: string };
export type Card = { id: string; name: string; pay_day: number; starts_on: string };
export type CardPayment = { card_id: string; month: string; paid_on: string };
export type Rango = 'semana' | 'mes' | 'año';

export const COLOR = { income: '#36ad78', expense: '#a874e8', saving: '#bf8a2e' };

const bogota = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' });
/** Desde cuándo cuenta: la fecha anotada o, si no hay, el día (en Bogotá) en que se anotó. */
const start = (e: Entry) => e.occurred_on ?? bogota.format(new Date(e.created_at));
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m: 1-12
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(Math.min(d, lastDay(y, m))).padStart(2, '0')}`;

/** Fechas en que el registro mueve plata dentro de [from, to]. Los cancelados no cuentan y lo que tiene fin para ahí. */
export function occurrences(e: Entry, from: string, to: string): string[] {
  if (e.status === 'cancelled' || !Number(e.amount)) return [];
  const s0 = start(e);
  if (e.period === 'once') return s0 >= from && s0 <= to ? [s0] : [];
  if (e.ends_on && e.ends_on < to) to = e.ends_on;
  const out: string[] = [];
  if (e.period === 'monthly') {
    const day = e.charge_day ?? +s0.slice(8, 10);
    let y = +from.slice(0, 4), m = +from.slice(5, 7);
    while (iso(y, m, 1) <= to) {
      const d = iso(y, m, day);
      if (d >= from && d <= to && d.slice(0, 7) >= s0.slice(0, 7)) out.push(d);
      if (++m > 12) { m = 1; y++; }
    }
    return out;
  }
  // Anual: el mismo día cada año, desde el primer cobro.
  const ref = e.next_charge ?? s0;
  for (let y = +from.slice(0, 4); y <= +to.slice(0, 4); y++) {
    const d = iso(y, +ref.slice(5, 7), +ref.slice(8, 10));
    if (d >= from && d <= to && y >= +s0.slice(0, 4)) out.push(d);
  }
  return out;
}

/** Fijo vigente: se repite, no está cancelado y no ha llegado a su última fecha. */
export function isFixed(e: Entry, today = todayISO()): boolean {
  return e.period !== 'once' && e.status !== 'cancelled' && !(e.ends_on && e.ends_on < today);
}

/** Valor mensual de lo fijo: mensual completo y anual dividido en 12. */
export function monthlyValue(e: Entry): number {
  if (!isFixed(e)) return 0;
  return e.period === 'monthly' ? Number(e.amount) : e.period === 'yearly' ? Number(e.amount) / 12 : 0;
}

export type Bucket = { label: string; from: string; to: string };

/** Los últimos periodos hasta hoy: 8 semanas, 12 meses o 4 años. */
export function buckets(r: Rango, today = todayISO()): Bucket[] {
  const out: Bucket[] = [];
  if (r === 'semana') {
    const monday = addDays(today, 1 - isoWeekday(today));
    for (let i = 7; i >= 0; i--) {
      const f = addDays(monday, -7 * i);
      out.push({ label: `${+f.slice(8, 10)} ${MES[+f.slice(5, 7) - 1]}`, from: f, to: addDays(f, 6) });
    }
  } else if (r === 'mes') {
    let y = +today.slice(0, 4), m = +today.slice(5, 7);
    for (let i = 0; i < 12; i++) {
      out.unshift({ label: MES[m - 1], from: iso(y, m, 1), to: iso(y, m, 31) });
      if (--m < 1) { m = 12; y--; }
    }
  } else {
    const y = +today.slice(0, 4);
    for (let i = 3; i >= 0; i--) out.push({ label: String(y - i), from: `${y - i}-01-01`, to: `${y - i}-12-31` });
  }
  return out;
}

export function total(entries: Entry[], kind: Entry['kind'], b: { from: string; to: string }) {
  return entries.filter((e) => e.kind === kind).reduce((a, e) => a + occurrences(e, b.from, b.to).length * Number(e.amount), 0);
}

/** La moneda en la que está la mayoría de los registros: en ella se hacen las gráficas. */
export function mainCurrency(entries: { currency: string }[], goals: { currency: string }[]): string {
  const n: Record<string, number> = {};
  [...entries, ...goals].forEach((x) => { n[x.currency] = (n[x.currency] ?? 0) + 1; });
  return Object.keys(n).sort((a, b) => n[b] - n[a])[0] ?? 'COP';
}

/** Número corto para las gráficas: 1,2 M · 350 mil · US$80. */
export function short(n: number, cur: string): string {
  const a = Math.abs(n), sign = n < 0 ? '−' : '';
  const v = a >= 1e6 ? `${(a / 1e6).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M` : a >= 1e3 ? `${Math.round(a / 1e3).toLocaleString('es-CO')} mil` : Math.round(a).toLocaleString('es-CO');
  return cur === 'USD' ? `${sign}US$${v}` : sign + v;
}

/** Cuánto hay que guardar cada mes para llegar a la meta en la fecha. */
export function perMonth(left: number, due: string | null, today = todayISO()): number | null {
  if (!due || left <= 0) return null;
  const months = (+due.slice(0, 4) - +today.slice(0, 4)) * 12 + (+due.slice(5, 7) - +today.slice(5, 7)) + 1;
  return months > 0 ? left / months : null;
}

/* ---------- Saldo ---------- */
/** Nota del primer aporte de una meta: esa plata ya estaba ahorrada, así que no sale del saldo. */
export const AHORRO_INICIAL = 'Lo que ya tenía ahorrado';

/**
 * Plata disponible al final del día `at`: el saldo anotado, más lo que entró, menos lo que salió y lo que se guardó desde entonces.
 * Lo pendiente no cuenta hasta que se marca como pagado. Antes del día en que se anotó no se sabe: null.
 */
export function balanceAt(b: Balance | undefined, entries: Entry[], moves: Move[], at: string): number | null {
  if (!b || at < b.as_of) return null;
  const desde = addDays(b.as_of, 1);
  // Lo del mismo día solo cuenta si se anotó después del saldo; si no, el saldo ya lo traía.
  const cuenta = (day: string, created: string) => day <= at && (day >= desde || (day === b.as_of && Date.parse(created) > Date.parse(b.set_at)));
  let v = Number(b.amount);
  for (const e of entries) {
    if (e.status === 'pending') continue;
    const n = e.period === 'once' ? (e.status !== 'cancelled' && cuenta(start(e), e.created_at) ? 1 : 0) : occurrences(e, desde, at).length;
    v += (e.kind === 'income' ? 1 : -1) * n * Number(e.amount);
  }
  for (const m of moves) if (m.note !== AHORRO_INICIAL && cuenta(m.occurred_on, m.created_at)) v -= Number(m.amount);
  return v;
}

/** Primer y último día del mes que está `delta` meses antes o después de hoy. */
export function monthRange(delta = 0, today = todayISO()): { from: string; to: string } {
  const from = addMonths(today.slice(0, 8) + '01', delta);
  return { from, to: from.slice(0, 8) + String(lastDay(+from.slice(0, 4), +from.slice(5, 7))).padStart(2, '0') };
}

/** La misma fecha `n` meses después; si ese mes es más corto, su último día. */
export function addMonths(day: string, n: number): string {
  const k = +day.slice(0, 4) * 12 + +day.slice(5, 7) - 1 + n;
  return iso(Math.floor(k / 12), (k % 12) + 1, +day.slice(8, 10));
}

/* ---------- Compras a cuotas ---------- */
export type Cuotas = {
  total: number; extra: number; veces: number;
  /** Interés mensual equivalente (0,096 = 9,6 %) y su efectivo anual. Null si las cuotas suman menos que el precio. */
  mensual: number | null; anual: number | null;
  /** Meses que tomaría juntar el precio guardando lo mismo que la cuota. */
  mesesAhorro: number;
};

export function cuotas(precio: number, n: number, cuota: number): Cuotas | null {
  if (!(precio > 0) || !(cuota > 0) || !Number.isInteger(n) || n < 1 || n > 600) return null;
  const total = n * cuota, extra = total - precio;
  let mensual: number | null = null;
  if (extra === 0) mensual = 0;
  else if (extra > 0) {
    // La tasa con la que las cuotas, traídas a hoy, valen el precio. Siempre está entre 0 y cuota / precio.
    let lo = 0, hi = cuota / precio;
    for (let i = 0; i < 100; i++) {
      const r = (lo + hi) / 2;
      if ((cuota * (1 - Math.pow(1 + r, -n))) / r > precio) lo = r; else hi = r;
    }
    mensual = (lo + hi) / 2;
  }
  return { total, extra, veces: total / precio, mensual, anual: mensual === null ? null : Math.pow(1 + mensual, 12) - 1, mesesAhorro: Math.ceil(precio / cuota) };
}

/** Lee un valor escrito a la colombiana: «200.000», «19,99» o «200000». */
export function leerValor(t: string): number {
  const v = t.trim().replace(/\./g, '').replace(',', '.');
  return v ? Number(v) : NaN;
}

/* ---------- Tarjetas ---------- */
export type Pago = { due: string; month: string; days: number };

/** El pago sin marcar más antiguo de la tarjeta. `days` < 0 son días de atraso. La base hace la misma cuenta para los avisos (private.tarjeta_por_pagar). */
export function proximoPago(c: Card, payments: CardPayment[], today = todayISO()): Pago {
  const paid = new Set(payments.filter((p) => p.card_id === c.id).map((p) => p.month));
  for (let month = c.starts_on.slice(0, 8) + '01'; ; month = addMonths(month, 1)) {
    const due = iso(+month.slice(0, 4), +month.slice(5, 7), c.pay_day);
    if (due >= c.starts_on && !paid.has(month)) return { due, month, days: Math.round((Date.parse(due) - Date.parse(today)) / 864e5) };
  }
}

export function textoPago(days: number): string {
  if (days < 0) return days === -1 ? '1 día de atraso' : `${-days} días de atraso`;
  if (days === 0) return 'Vence hoy';
  if (days === 1) return 'Vence mañana';
  return days === 7 ? 'Vence en una semana' : `Vence en ${days} días`;
}
