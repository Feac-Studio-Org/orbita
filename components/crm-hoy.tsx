import Link from 'next/link';
import { CRM_URL, leerCrm, tokenCrm } from '@/lib/crm';
import { deHoy, dinero, horaBogota, porCerrar, totales } from '@/lib/crm-resumen';
import { fmtDate, todayISO } from '@/lib/format';
import { requireUser } from '@/lib/supabase/server';

const TIPO: Record<string, string> = { llamada: 'Llamada', reunion: 'Reunión', tarea: 'Tarea', whatsapp: 'WhatsApp', correo: 'Correo', nota: 'Nota' };
const fuera = { target: '_blank', rel: 'noopener noreferrer' } as const;

/** Las ventas de G-gesti CRM en Inicio (ORB-50). Solo lee. Si no hay conexión no ocupa espacio; si falla, lo dice y el resto de la página sigue. */
export async function CrmHoy() {
  const { supabase } = await requireUser();
  const token = await tokenCrm(supabase);
  if (!token) return null;
  let d: Awaited<ReturnType<typeof leerCrm>>;
  try { d = await leerCrm(token); } catch (e) {
    return (
      <section className="panel">
        <div className="panel-head"><h2>Ventas</h2><Link className="link" href="/ajustes/crm">Revisar conexión</Link></div>
        <p className="muted">{(e as Error).message}</p>
      </section>
    );
  }
  const hoy = todayISO();
  const pend = deHoy(d.actividades, hoy), abiertas = porCerrar(d.oportunidades), suma = totales(abiertas);
  return (
    <div className="grid g-2">
      <section className="panel">
        <div className="panel-head"><h2>Ventas para hoy</h2><a className="link" href={`${CRM_URL}/actividades`} {...fuera}>Ver en el CRM</a></div>
        {pend.length ? (
          <div className="list">{pend.slice(0, 6).map((a) => (
            <a key={a.id} className="row" href={a.oportunidad_id ? `${CRM_URL}/oportunidades/${a.oportunidad_id}` : `${CRM_URL}/actividades`} {...fuera}>
              <span className="tag">{TIPO[a.tipo] ?? 'Actividad'}</span><div className="t"><b>{a.titulo}</b></div>
              <span className={'tag num ' + (a.atrasada ? 'bad' : '')}>{a.atrasada ? `Atrasada · ${fmtDate(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date(a.vence_en!)))}` : horaBogota(a.vence_en!)}</span>
            </a>
          ))}{pend.length > 6 && <p className="muted">Y {pend.length - 6} más.</p>}</div>
        ) : <p className="muted">Nada pendiente en el CRM para hoy.</p>}
      </section>
      <section className="panel">
        <div className="panel-head"><h2>Oportunidades abiertas</h2><span className="label num">{abiertas.length}{d.hayMas ? '+' : ''}{suma.length ? ` · ${suma.join(' · ')}${d.hayMas ? ' o más' : ''}` : ''}</span></div>
        {abiertas.length ? (
          <div className="list">{abiertas.slice(0, 6).map((o) => (
            <a key={o.id} className="row" href={`${CRM_URL}/oportunidades/${o.id}`} {...fuera}>
              <span className="tag v">{o.etapa?.nombre ?? 'Sin etapa'}</span>
              <div className="t"><b>{o.titulo}</b>{/^[1-9]\d*$/.test(o.valor_menor ?? '') && <span className="num">{dinero(BigInt(o.valor_menor!), o.moneda)}</span>}</div>
              {o.cierre_esperado ? <span className={'tag num ' + (o.cierre_esperado.slice(0, 10) < hoy ? 'warn' : '')}>Cierre {fmtDate(o.cierre_esperado)}</span> : <span />}
            </a>
          ))}</div>
        ) : <p className="muted">No hay oportunidades abiertas.</p>}
      </section>
    </div>
  );
}
