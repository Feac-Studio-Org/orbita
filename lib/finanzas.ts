/* Cálculos de Finanzas: cuándo cae cada ingreso o gasto y cómo se agrupa por semana, mes o año. */
import { MES, addDays, isoWeekday, todayISO } from './format';

export type Entry = {
  id: string; kind: 'expense' | 'income'; concept: string; amount: number; currency: string;
  period: 'once' | 'monthly' | 'yearly'; status: 'paid' | 'pending' | 'active' | 'cancelled';
  charge_day: number | null; next_charge: string | null; occurred_on: string | null; created_at: string;
  project_id: string | null; note: string;
};
export type Goal = { id: string; name: string; target: number; currency: string; due_on: string | null; note: string; done: boolean; created_at: string };
export type Move = { id: string; goal_id: string; amount: number; occurred_on: string; note: string };
export type Rango = 'semana' | 'mes' | 'año';

export const COLOR = { income: '#36ad78', expense: '#a874e8', saving: '#bf8a2e' };

const bogota = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' });
/** Desde cuándo cuenta: la fecha anotada o, si no hay, el día (en Bogotá) en que se anotó. */
const start = (e: Entry) => e.occurred_on ?? bogota.format(new Date(e.created_at));
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m: 1-12
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(Math.min(d, lastDay(y, m))).padStart(2, '0')}`;

/** Fechas en que el registro mueve plata dentro de [from, to]. Los cancelados no cuentan. */
export function occurrences(e: Entry, from: string, to: string): string[] {
  if (e.status === 'cancelled' || !Number(e.amount)) return [];
  const s0 = start(e);
  if (e.period === 'once') return s0 >= from && s0 <= to ? [s0] : [];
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

/** Valor mensual de lo fijo: mensual completo y anual dividido en 12. */
export function monthlyValue(e: Entry): number {
  if (e.status === 'cancelled') return 0;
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
