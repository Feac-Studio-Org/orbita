import Link from 'next/link';
import { getContext } from '@/lib/data';
import { FIN_STATUS, PERIOD, fmtDate, money, todayISO } from '@/lib/format';
import { Empty, ViewHead } from '@/components/bits';
import { addSavingMove, createCard, createExpense, createGoal, deleteCard, deleteExpense, deleteGoal, deleteSavingMove, payCard, setBalance, setExpenseStatus, setGoalDone, unpayCard, updateCard } from '@/lib/actions';
import { DeleteButton } from '@/components/delete-button';
import { AreaLine, PairColumns, Ring, StackBars } from '@/components/charts';
import { HojaCelda } from '@/components/hoja-celda';
import { SimuladorCuotas } from '@/components/simulador-cuotas';
import { AHORRO_INICIAL, COLOR, balanceAt, buckets, isFixed, mainCurrency, monthRange, monthlyValue, occurrences, perMonth, proximoPago, short, textoPago, total, type Balance, type Card, type CardPayment, type Entry, type Goal, type Move, type Rango } from '@/lib/finanzas';

export const metadata = { title: 'Finanzas' };

function sums(rows: { amount: number; currency: string }[]) {
  const t: Record<string, number> = {};
  rows.forEach((r) => { if (Number(r.amount)) t[r.currency] = (t[r.currency] ?? 0) + Number(r.amount); });
  const k = Object.keys(t);
  return k.length ? k.map((c) => money(t[c], c)).join(' · ') : '0';
}

const VISTAS = [['resumen', 'Resumen'], ['movimientos', 'Ingresos y gastos'], ['ahorro', 'Ahorro'], ['tarjetas', 'Tarjetas'], ['cuotas', 'Simulador de cuotas']] as const;
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const mes = (day: string) => MESES[+day.slice(5, 7) - 1];

type SP = { espacio?: string; proyecto?: string; vista?: string; rango?: string; tipo?: string; error?: string; ok?: string };

export default async function Finance({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { supabase, spaces } = await getContext();
  const allowed = spaces.filter((s) => s.modules.finance !== false && ['owner', 'partner'].includes(s.role));
  if (!allowed.length) return <><ViewHead label="Finanzas" title="Finanzas" /><Empty action={<Link className="pill" href="/ajustes">Ir a Ajustes</Link>}>Ningún espacio tiene finanzas activas.</Empty></>;
  const space = allowed.find((s) => s.id === sp.espacio) ?? allowed[0];
  const proj = space.projects.find((p) => p.key === sp.proyecto);
  const vista = VISTAS.find(([k]) => k === sp.vista)?.[0] ?? 'resumen';
  const rango: Rango = sp.rango === 'semana' || sp.rango === 'año' ? sp.rango : 'mes';

  let q = supabase.from('finance_entries').select('*').eq('space_id', space.id).order('created_at');
  if (proj && (vista === 'resumen' || vista === 'movimientos')) q = q.eq('project_id', proj.id);
  const [{ data }, { data: g }, { data: m }, { data: b }, { data: c }, { data: cp }] = await Promise.all([
    q,
    supabase.from('savings_goals').select('id, name, target, currency, due_on, note, done, created_at').eq('space_id', space.id).order('created_at'),
    supabase.from('savings_moves').select('id, goal_id, amount, occurred_on, note, created_at').eq('space_id', space.id).order('occurred_on', { ascending: false }).order('created_at', { ascending: false }),
    supabase.from('finance_balances').select('currency, amount, as_of, set_at').eq('space_id', space.id),
    supabase.from('finance_cards').select('id, name, pay_day, starts_on').eq('space_id', space.id).order('created_at'),
    supabase.from('finance_card_payments').select('card_id, month, paid_on').eq('space_id', space.id).order('month', { ascending: false }),
  ]);
  const rows = (data ?? []) as Entry[];
  const goals = (g ?? []) as Goal[];
  const moves = (m ?? []) as Move[];
  const balances = (b ?? []) as Balance[];
  const cards = (c ?? []) as Card[];
  const payments = (cp ?? []) as CardPayment[];

  const base = `/finanzas?espacio=${space.id}${proj ? '&proyecto=' + proj.key : ''}`;
  const link = (p: Partial<Record<'vista' | 'rango' | 'tipo', string>>) => {
    const u = new URLSearchParams({ espacio: space.id });
    if (proj) u.set('proyecto', proj.key);
    const v = p.vista ?? vista; if (v !== 'resumen') u.set('vista', v);
    const r = p.rango ?? (sp.rango ?? ''); if (r && v === 'resumen') u.set('rango', r);
    const t = p.tipo ?? (v === 'movimientos' ? sp.tipo ?? '' : ''); if (t) u.set('tipo', t);
    return '/finanzas?' + u.toString();
  };
  const ret = link({});

  return (
    <>
      <ViewHead label="Separadas por espacio" title="Finanzas" text="Ingresos, gastos fijos, lo que ahorras y en qué se va la plata. Cada espacio lleva sus cuentas aparte: lo personal no se mezcla con el estudio ni con un espacio donde eres socio." />
      {sp.error && <p className="err" role="alert">{sp.error}</p>}
      {sp.ok && <p className="ok-msg" role="status">{sp.ok}</p>}
      <nav className="tabs">{allowed.map((s) => <Link key={s.id} className="tab" href={`/finanzas?espacio=${s.id}${vista !== 'resumen' ? '&vista=' + vista : ''}`} aria-current={s.id === space.id ? 'page' : undefined}>{s.name}{s.role === 'partner' ? ' · socio' : ''}</Link>)}</nav>
      {space.role === 'partner' && <div className="callout">Eres socio de {space.name}, no dueño. Estas cuentas son del espacio compartido y no se suman a las tuyas personales.</div>}
      <div className="fin-bar">
        <div className="chips" role="tablist" aria-label="Vista">
          {VISTAS.map(([k, l]) => (
            <Link key={k} className="chip" href={link({ vista: k, tipo: '' })} aria-current={vista === k ? 'page' : undefined}>{l}</Link>
          ))}
        </div>
        {space.kind === 'personal' && <span className="note">Solo tú ves esta pestaña.</span>}
      </div>
      {(vista === 'resumen' || vista === 'movimientos') && space.projects.length > 1 && (
        <div className="chips">
          <Link className="chip" href={`/finanzas?espacio=${space.id}${vista !== 'resumen' ? '&vista=' + vista : ''}`} aria-current={!proj ? 'page' : undefined}>Todo el espacio</Link>
          {space.projects.map((p) => <Link key={p.key} className="chip" href={`/finanzas?espacio=${space.id}&proyecto=${p.key}${vista !== 'resumen' ? '&vista=' + vista : ''}`} aria-current={proj?.key === p.key ? 'page' : undefined}>{p.name}</Link>)}
        </div>
      )}

      {vista === 'resumen' && <PagosCerca cards={cards} payments={payments} spaceId={space.id} ret={ret} />}
      {vista === 'resumen' && <Resumen rows={rows} goals={goals} moves={moves} balances={balances} rango={rango} link={link} base={base} spaceId={space.id} proj={proj?.name} ret={ret} />}
      {vista === 'movimientos' && <Movimientos rows={rows} tipo={sp.tipo} space={space} proj={proj} ret={ret} link={link} />}
      {vista === 'ahorro' && <Ahorro goals={goals} moves={moves} spaceId={space.id} ret={ret} />}
      {vista === 'tarjetas' && <Tarjetas cards={cards} payments={payments} spaceId={space.id} ret={ret} />}
      {vista === 'cuotas' && <Simulador rows={rows} goals={goals} moves={moves} balances={balances} space={space.id} />}
    </>
  );
}

/* ---------- Resumen: el mes, la hoja de presupuesto y las gráficas ---------- */
function Resumen({ rows, goals, moves, balances, rango, link, base, spaceId, proj, ret }: { rows: Entry[]; goals: Goal[]; moves: Move[]; balances: Balance[]; rango: Rango; link: (p: Record<string, string>) => string; base: string; spaceId: string; proj?: string; ret: string }) {
  const cur = mainCurrency(rows, goals);
  const inCur = rows.filter((r) => r.currency === cur);
  const others = rows.length - inCur.length;
  const today = todayISO();
  const month = monthRange(0, today), prev = monthRange(-1, today);
  const goalCur = new Set(goals.filter((x) => x.currency === cur).map((x) => x.id));

  const fixedInc = inCur.filter((r) => r.kind === 'income' && isFixed(r, today));
  const fixedExp = inCur.filter((r) => r.kind === 'expense' && isFixed(r, today));
  const fi = fixedInc.reduce((a, r) => a + monthlyValue(r), 0), fe = fixedExp.reduce((a, r) => a + monthlyValue(r), 0);
  const savedAll = moves.filter((x) => goalCur.has(x.goal_id)).reduce((a, x) => a + Number(x.amount), 0);

  const bs = buckets(rango, today);
  const fmt = (n: number) => short(n, cur);
  // Gastos del mes por concepto, de mayor a menor.
  const byConcept: Record<string, number> = {};
  inCur.filter((r) => r.kind === 'expense').forEach((r) => { const n = occurrences(r, month.from, month.to).length * Number(r.amount); if (n) byConcept[r.concept] = (byConcept[r.concept] ?? 0) + n; });
  const top = Object.entries(byConcept).sort((a, b) => b[1] - a[1]);
  const shown = top.slice(0, 6), rest = top.slice(6).reduce((a, [, v]) => a + v, 0);
  // Ahorro acumulado al final de cada periodo.
  const acc = bs.map((b) => ({ label: b.label, value: moves.filter((x) => goalCur.has(x.goal_id) && x.occurred_on <= b.to).reduce((a, x) => a + Number(x.amount), 0) }));

  if (!rows.length && !goals.length) return (
    <Empty action={<Link className="pill solid" href={link({ vista: 'movimientos' })}>Anotar el primer ingreso o gasto</Link>}>
      Anota lo que te entra (sueldo, pagos de clientes) y tus gastos fijos (arriendo, servicios, suscripciones). Aquí verás cuánto te queda cada mes, cuánto llevas ahorrado y las gráficas por semana, mes y año.
    </Empty>
  );

  return (
    <>
      <TablaResumen entries={inCur} moves={moves.filter((x) => goalCur.has(x.goal_id))} balance={balances.find((x) => x.currency === cur)} cur={cur} month={month} prev={prev} today={today} spaceId={spaceId} proj={proj} ret={ret} />

      <section className="panel">
        <div className="panel-head">
          <h2>Ingresos y gastos por {rango}</h2>
          <div className="chips">{(['semana', 'mes', 'año'] as const).map((r) => <Link key={r} className="chip" href={link({ rango: r })} aria-current={rango === r ? 'page' : undefined}>{r === 'semana' ? 'Semanas' : r === 'mes' ? 'Meses' : 'Años'}</Link>)}</div>
        </div>
        <PairColumns labels={bs.map((b) => b.label)} format={fmt} series={[
          { name: 'Ingresos', color: COLOR.income, values: bs.map((b) => total(inCur, 'income', b)) },
          { name: 'Gastos', color: COLOR.expense, values: bs.map((b) => total(inCur, 'expense', b)) },
        ]} />
        <p className="note">Valores en {cur === 'USD' ? 'dólares' : 'pesos'}. Lo mensual cuenta cada mes desde que empezó y lo anual en su fecha; lo cancelado no cuenta.{others ? ` ${others} registro${others > 1 ? 's' : ''} en otra moneda no entra${others > 1 ? 'n' : ''} en la gráfica.` : ''}</p>
      </section>

      <div className="fin-grid">
        <section className="panel">
          <div className="panel-head"><h2>Presupuesto mensual</h2><span className="label">Edita como en Excel</span></div>
          <div className="hoja" role="table" aria-label="Presupuesto mensual">
            <div className="hoja-sec" role="row"><span role="columnheader">Ingresos fijos</span><span role="columnheader" className="num">Al mes</span></div>
            {fixedInc.length ? fixedInc.map((r) => <HojaFila key={r.id} r={r} />) : <p className="note hoja-empty">Sin ingresos fijos. <Link className="link" href={link({ vista: 'movimientos' })}>Anota tu sueldo o lo que te entra cada mes</Link>.</p>}
            <div className="hoja-total" role="row"><span>Total ingresos</span><b className="num">{money(fi, cur)}</b></div>
            <div className="hoja-sec" role="row"><span role="columnheader">Gastos fijos</span><span role="columnheader" className="num">Al mes</span></div>
            {fixedExp.length ? fixedExp.map((r) => <HojaFila key={r.id} r={r} />) : <p className="note hoja-empty">Sin gastos fijos. <Link className="link" href={link({ vista: 'movimientos' })}>Anota arriendo, servicios o suscripciones</Link>.</p>}
            <div className="hoja-total" role="row"><span>Total gastos fijos</span><b className="num">{money(fe, cur)}</b></div>
            <div className={'hoja-result' + (fi - fe < 0 ? ' neg' : '')} role="row"><span>Libre cada mes</span><b className="num">{money(fi - fe, cur)}</b></div>
            <div className="hoja-total" role="row"><span>Ahorrado en total</span><b className="num">{money(savedAll, cur)}</b></div>
          </div>
          <p className="note">Cambia un nombre o un valor y sal del campo: se guarda solo. Lo anual se reparte en 12.</p>
        </section>

        <section className="panel">
          <div className="panel-head"><h2>En qué se va la plata</h2><span className="label">Este mes</span></div>
          {shown.length ? (
            <StackBars rows={[...shown, ...(rest ? [['Otros', rest] as [string, number]] : [])].map(([k, v]) => ({ label: k, parts: [{ label: k, value: v, color: COLOR.expense }], right: fmt(v) }))} />
          ) : <p className="note">Todavía no hay gastos este mes.</p>}
          <div className="panel-head" style={{ marginTop: 8 }}><h2>Ahorro acumulado</h2><Link className="link" href={base + '&vista=ahorro'}>Ver metas</Link></div>
          {goals.length ? <AreaLine points={acc} format={fmt} height={150} /> : <p className="note">Crea una meta de ahorro para ver cómo crece. <Link className="link" href={base + '&vista=ahorro'}>Crear meta</Link></p>}
        </section>
      </div>
    </>
  );
}

/** El mes en una tabla corta, comparado con el anterior. El saldo es de todo el espacio, así que no sale al filtrar un proyecto. */
function TablaResumen({ entries, moves, balance, cur, month, prev, today, spaceId, proj, ret }: { entries: Entry[]; moves: Move[]; balance?: Balance; cur: string; month: { from: string; to: string }; prev: { from: string; to: string }; today: string; spaceId: string; proj?: string; ret: string }) {
  const fixed = entries.filter((e) => e.period !== 'once'), once = entries.filter((e) => e.period === 'once');
  const cuentas = (r: { from: string; to: string }) => {
    const ing = total(entries, 'income', r), fij = total(fixed, 'expense', r), vari = total(once, 'expense', r);
    const aho = moves.filter((x) => x.note !== AHORRO_INICIAL && x.occurred_on >= r.from && x.occurred_on <= r.to).reduce((a, x) => a + Number(x.amount), 0);
    return { ing, fij, vari, gas: fij + vari, aho, queda: ing - fij - vari - aho };
  };
  const a = cuentas(month), p = cuentas(prev);
  const saldo = balanceAt(balance, entries, moves, today), saldoPrev = balanceAt(balance, entries, moves, prev.to);
  // `mejor` dice si que suba es bueno (1), malo (-1) o ninguno (0): solo cambia el color; el signo siempre se ve.
  const filas: { k: string; now: number | null; before: number | null; mejor: number; cls?: string }[] = [
    ...(proj ? [] : [{ k: 'Saldo', now: saldo, before: saldoPrev, mejor: 1, cls: 'fin-clave' }]),
    { k: 'Ingresos', now: a.ing, before: p.ing, mejor: 1 },
    { k: 'Gastos', now: a.gas, before: p.gas, mejor: -1 },
    { k: 'Gastos fijos', now: a.fij, before: p.fij, mejor: -1, cls: 'fin-parte' },
    { k: 'Gastos variables', now: a.vari, before: p.vari, mejor: -1, cls: 'fin-parte' },
    { k: 'Ahorro', now: a.aho, before: p.aho, mejor: 1 },
    { k: 'Te queda del mes', now: a.queda, before: p.queda, mejor: 1, cls: 'fin-clave' },
  ];
  const v = (n: number | null) => n === null ? <span className="muted">—</span> : <span className={n < 0 ? 'fin-neg' : undefined}>{money(n, cur)}</span>;
  return (
    <section className="panel">
      <div className="panel-head"><h2>Resumen de {mes(month.from)}</h2><span className="label">{proj ?? 'Todo el espacio'}</span></div>
      <div className="table-wrap"><table className="t keep fin-res">
        <thead><tr><th>Cuenta</th><th>Este mes</th><th>Mes pasado</th><th>Diferencia</th></tr></thead>
        <tbody>
          {filas.map((f) => {
            const d = f.now === null || f.before === null ? null : f.now - f.before;
            return (
              <tr key={f.k} className={f.cls}>
                <th scope="row">{f.k}</th>
                <td className="num">{f.k === 'Saldo' && f.now === null ? <span className="muted">Sin anotar</span> : v(f.now)}</td>
                <td className="num">{v(f.before)}</td>
                <td className={'num' + (d && f.mejor ? (d * f.mejor > 0 ? ' fin-in' : ' fin-neg') : ' muted')}>{d === null ? '—' : d === 0 ? 'Igual' : `${d > 0 ? '+' : '−'} ${money(Math.abs(d), cur)}`}</td>
              </tr>
            );
          })}
        </tbody>
      </table></div>
      <p className="note">Fijos son los que se repiten; variables, los de una sola vez. El mes cuenta completo, también lo que falta por cobrarse.{!proj && balance ? ` El saldo es lo disponible hoy: parte de ${money(balance.amount, cur)} anotados el ${fmtDate(balance.as_of)}, sin contar lo pendiente ni lo guardado en metas.` : ''}</p>
      {!proj && (
        <details className="add">
          <summary className="link" style={{ fontSize: 14 }}>{balance ? 'Corregir mi saldo' : '+ Anotar con cuánto arranco'}</summary>
          <form className="fin-saldo" action={setBalance}>
            <input type="hidden" name="space" value={spaceId} /><input type="hidden" name="currency" value={cur} /><input type="hidden" name="return" value={ret} />
            <label className="field">Cuánta plata tienes ahora ({cur})<input name="amount" inputMode="decimal" required placeholder="0" /></label>
            <button className="pill solid" type="submit">Guardar</button>
          </form>
          <p className="note">Sin lo que ya tienes en metas de ahorro. Desde este momento, cada ingreso o gasto que anotes lo mueve solo.</p>
        </details>
      )}
    </section>
  );
}

function HojaFila({ r }: { r: Entry }) {
  return (
    <div className="hoja-row" role="row">
      <span role="cell" className="hoja-c"><HojaCelda id={r.id} field="concept" value={r.concept} label={`Concepto de ${r.concept}`} /></span>
      <span role="cell" className="hoja-v">
        <HojaCelda id={r.id} field="amount" value={Number(r.amount).toLocaleString('es-CO', { maximumFractionDigits: 2 })} label={`Valor de ${r.concept}`} money />
        <em className="note">{r.period === 'yearly' ? `anual · ${short(monthlyValue(r), r.currency)} al mes` : r.currency === 'USD' ? 'US$ al mes' : 'al mes'}{r.ends_on ? ` · hasta ${fmtDate(r.ends_on).split(' ')[1]} ${r.ends_on.slice(0, 4)}` : ''}</em>
      </span>
    </div>
  );
}

/* ---------- Ingresos y gastos: la lista completa y el formulario ---------- */
function Movimientos({ rows, tipo, space, proj, ret, link }: { rows: Entry[]; tipo?: string; space: { id: string; name: string; kind: string; projects: { id: string; key: string; name: string }[] }; proj?: { id: string; key: string }; ret: string; link: (p: Record<string, string>) => string }) {
  const kind = tipo === 'ingresos' ? 'income' : tipo === 'gastos' ? 'expense' : null;
  const list = kind ? rows.filter((r) => r.kind === kind) : rows;
  return (
    <>
      <div className="chips">
        {([['', 'Todo'], ['ingresos', 'Ingresos'], ['gastos', 'Gastos']] as const).map(([k, l]) => <Link key={k} className="chip" href={link({ tipo: k })} aria-current={(tipo ?? '') === k ? 'page' : undefined}>{l} <span className="num">{k ? rows.filter((r) => r.kind === (k === 'ingresos' ? 'income' : 'expense')).length : rows.length}</span></Link>)}
      </div>
      {list.length > 0 && (
        <div className="stat-row">
          <div className="stat"><span className="label">Ingresos fijos</span><b className="num">{sums(rows.filter((r) => r.kind === 'income' && r.period === 'monthly' && isFixed(r)))}</b><span>al mes</span></div>
          <div className="stat"><span className="label">Gastos fijos</span><b className="num">{sums(rows.filter((r) => r.kind === 'expense' && r.period === 'monthly' && isFixed(r)))}</b><span>al mes</span></div>
          <div className="stat"><span className="label">Anuales</span><b className="num">{sums(rows.filter((r) => r.kind === 'expense' && r.period === 'yearly' && r.status !== 'cancelled'))}</b><span>renovaciones</span></div>
          <div className="stat"><span className="label">Por pagar</span><b className="num">{sums(rows.filter((r) => r.status === 'pending'))}</b><span>pendiente</span></div>
        </div>
      )}
      {list.length ? (
        <div className="table-wrap"><table className="t fin-t"><thead><tr><th>Concepto</th><th>Valor</th><th>Tipo</th><th>Estado</th><th>Proyecto</th><th></th></tr></thead><tbody>
          {list.map((f) => (
            <tr key={f.id}>
              <td><b style={{ fontWeight: 500 }}>{f.concept}</b>{f.note && <div className="note">{f.note}</div>}{(f.charge_day || f.next_charge || f.occurred_on) && <div className="note">{f.charge_day ? `${f.kind === 'income' ? 'Entra' : 'Cobra'} el día ${f.charge_day}` : f.next_charge ? `Renueva el ${fmtDate(f.next_charge)}` : fmtDate(f.occurred_on)}{f.ends_on ? ` · hasta el ${fmtDate(f.ends_on)} ${f.ends_on.slice(0, 4)}` : ''}</div>}</td>
              <td className={'num ' + (f.kind === 'income' ? 'fin-in' : '')}>{Number(f.amount) ? (f.kind === 'income' ? '+ ' : '') + money(f.amount, f.currency) : 'Gratis'}</td>
              <td className="muted"><span className="fin-kind"><i style={{ background: f.kind === 'income' ? COLOR.income : COLOR.expense }} />{f.kind === 'income' ? 'Ingreso' : 'Gasto'} · {PERIOD[f.period].toLowerCase()}</span></td>
              <td><span className={'tag ' + (f.status === 'pending' ? 'warn' : f.status === 'paid' ? 'ok' : f.status === 'cancelled' ? '' : 'v')}>{f.kind === 'income' && f.status === 'paid' ? 'Recibido' : f.kind === 'income' && f.status === 'pending' ? 'Por recibir' : FIN_STATUS[f.status]}</span></td>
              <td className="muted">{space.projects.find((p) => p.id === f.project_id)?.name ?? 'Todo el espacio'}</td>
              <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                {f.status === 'pending' && <form action={setExpenseStatus} style={{ display: 'inline' }}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="status" value="paid" /><input type="hidden" name="return" value={ret} /><button className="link" type="submit">{f.kind === 'income' ? 'Recibido' : 'Pagado'}</button></form>}
                {f.status === 'active' && f.period !== 'once' && <form action={setExpenseStatus} style={{ display: 'inline' }}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="status" value="cancelled" /><input type="hidden" name="return" value={ret} /><button className="link" type="submit">{f.kind === 'income' ? 'Terminó' : 'Cancelar'}</button></form>}
                {' '}<DeleteButton action={deleteExpense} fields={{ id: f.id, return: ret }} what={`«${f.concept}»`} />
              </td>
            </tr>
          ))}
        </tbody></table></div>
      ) : <Empty>{kind === 'income' ? 'Todavía no has anotado ingresos.' : kind === 'expense' ? 'Todavía no has anotado gastos.' : space.kind === 'personal' ? 'Todavía no has anotado ingresos ni gastos personales.' : 'No hay nada anotado aquí.'}</Empty>}

      <details className="panel add" open={!rows.length}>
        <summary className="link" style={{ fontSize: 14 }}>+ Anotar ingreso o gasto en {space.name}</summary>
        <form className="form" action={createExpense}>
          <input type="hidden" name="space" value={space.id} /><input type="hidden" name="return" value={ret} />
          <div className="two">
            <label className="field">Es un<select name="kind" defaultValue={kind ?? 'expense'}><option value="expense">Gasto</option><option value="income">Ingreso</option></select></label>
            <label className="field">Se repite<select name="period"><option value="once">Una sola vez</option><option value="monthly">Cada mes (fijo)</option><option value="yearly">Cada año</option></select></label>
          </div>
          <div className="two"><label className="field">Concepto<input name="concept" required placeholder="Ej.: Sueldo, arriendo, mercado, dominio" /></label><label className="field">Valor<input name="amount" required inputMode="decimal" placeholder="0" /></label></div>
          <div className="two">
            <label className="field">Moneda<select name="currency"><option value="COP">Pesos (COP)</option><option value="USD">Dólares (USD)</option></select></label>
            {space.projects.length > 0 ? <label className="field">Proyecto<select name="project" defaultValue={proj?.id ?? ''}><option value="">Todo el espacio</option>{space.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label> : <span />}
          </div>
          <div className="two"><label className="field">Fecha (o desde cuándo)<input type="date" name="occurred_on" /></label><label className="field">Día del mes en que entra o se cobra<input name="charge_day" type="number" min={1} max={31} /></label></div>
          <div className="two">
            <label className="field">Estado<select name="status"><option value="">Automático</option><option value="paid">Pagado o recibido</option><option value="pending">Por pagar o por recibir</option><option value="active">Fijo activo</option></select></label>
            <label className="field">Nota<input name="note" /></label>
          </div>
          <button className="pill solid" type="submit" style={{ alignSelf: 'flex-start' }}>Guardar</button>
        </form>
      </details>
    </>
  );
}

/* ---------- Tarjetas: cuándo toca pagar y qué meses ya están pagos ---------- */
function YaPague({ card, month, spaceId, ret, solid }: { card: Card; month: string; spaceId: string; ret: string; solid?: boolean }) {
  return (
    <form action={payCard}>
      <input type="hidden" name="id" value={card.id} /><input type="hidden" name="space" value={spaceId} /><input type="hidden" name="month" value={month} /><input type="hidden" name="return" value={ret} />
      <button className={'pill mini' + (solid ? ' solid' : '')} type="submit">Ya pagué {mes(month)}</button>
    </form>
  );
}

/** En el resumen, solo las tarjetas atrasadas o que vencen en una semana o menos. */
function PagosCerca({ cards, payments, spaceId, ret }: { cards: Card[]; payments: CardPayment[]; spaceId: string; ret: string }) {
  const cerca = cards.map((c) => ({ c, p: proximoPago(c, payments) })).filter((x) => x.p.days <= 7).sort((a, b) => a.p.days - b.p.days);
  if (!cerca.length) return null;
  return (
    <section className="panel fin-cerca" aria-label="Pagos de tarjeta cerca">
      {cerca.map(({ c, p }) => (
        <div key={c.id}>
          <span className={'tag ' + (p.days < 0 ? 'bad' : 'warn')}>{textoPago(p.days)}</span>
          <b>{c.name}</b>
          <YaPague card={c} month={p.month} spaceId={spaceId} ret={ret} />
        </div>
      ))}
    </section>
  );
}

function Tarjetas({ cards, payments, spaceId, ret }: { cards: Card[]; payments: CardPayment[]; spaceId: string; ret: string }) {
  const lista = cards.map((c) => ({ c, p: proximoPago(c, payments), last: payments.find((x) => x.card_id === c.id) })).sort((a, b) => a.p.days - b.p.days);
  return (
    <>
      {lista.length ? (
        <div className="goal-grid">
          {lista.map(({ c, p, last }) => (
            <section className="panel" key={c.id}>
              <div className="panel-head"><h2>{c.name}</h2><span className={'tag ' + (p.days < 0 ? 'bad' : p.days <= 7 ? 'warn' : '')}>{textoPago(p.days)}</span></div>
              <p className="note">Pago de {mes(p.month)}: {fmtDate(p.due)}. Se paga el día {c.pay_day} de cada mes.</p>
              <YaPague card={c} month={p.month} spaceId={spaceId} ret={ret} solid={p.days <= 7} />
              {last && (
                <div className="inline goal-actions">
                  <span className="note">Pagaste {mes(last.month)} el {fmtDate(last.paid_on)}</span>
                  <form action={unpayCard}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="month" value={last.month} /><input type="hidden" name="return" value={ret} /><button className="link" type="submit">Deshacer</button></form>
                </div>
              )}
              <div className="fin-card-pie">
                <details className="add">
                  <summary className="link">Editar</summary>
                  <form className="form" action={updateCard}>
                    <input type="hidden" name="id" value={c.id} /><input type="hidden" name="return" value={ret} />
                    <div className="two"><label className="field">Nombre<input name="name" required maxLength={80} defaultValue={c.name} /></label><label className="field">Día de pago<input name="pay_day" type="number" min={1} max={31} required defaultValue={c.pay_day} /></label></div>
                    <button className="pill mini solid" type="submit" style={{ alignSelf: 'flex-start' }}>Guardar</button>
                  </form>
                </details>
                <DeleteButton action={deleteCard} fields={{ id: c.id, return: ret }} what={`la tarjeta «${c.name}»`} detail="También se borran sus pagos marcados y dejan de llegar los avisos." />
              </div>
            </section>
          ))}
        </div>
      ) : <Empty>Agrega tu tarjeta con su día de pago y Órbita te avisa antes de que se venza.</Empty>}
      <p className="note">Los avisos llegan a Órbita y al celular a las 7:00: 7, 5, 3 y 1 día antes, el mismo día y cada día de atraso hasta que marques el pago. Marcarlo no anota un gasto, para no contar dos veces lo que compraste. <Link className="link" href="/notificaciones">Elegir por dónde llegan</Link></p>
      <details className="panel add" open={!cards.length}>
        <summary className="link" style={{ fontSize: 14 }}>+ Agregar tarjeta</summary>
        <form className="form" action={createCard}>
          <input type="hidden" name="space" value={spaceId} /><input type="hidden" name="return" value={ret} />
          <div className="two"><label className="field">Nombre<input name="name" required maxLength={80} placeholder="Ej.: Visa del banco" /></label><label className="field">Día límite de pago<input name="pay_day" type="number" min={1} max={31} required placeholder="Del 1 al 31" /></label></div>
          <p className="note">Si el mes es más corto, cuenta su último día.</p>
          <button className="pill solid" type="submit" style={{ alignSelf: 'flex-start' }}>Guardar tarjeta</button>
        </form>
      </details>
    </>
  );
}

/* ---------- Simulador de cuotas ---------- */
function Simulador({ rows, goals, moves, balances, space }: { rows: Entry[]; goals: Goal[]; moves: Move[]; balances: Balance[]; space: string }) {
  const today = todayISO();
  const porMoneda = ['COP', 'USD'].map((cur) => {
    const es = rows.filter((r) => r.currency === cur), ids = new Set(goals.filter((g) => g.currency === cur).map((g) => g.id));
    const fijo = (k: Entry['kind']) => es.filter((r) => r.kind === k).reduce((a, r) => a + monthlyValue(r), 0);
    return [cur, { ingresos: fijo('income'), gastos: fijo('expense') }, balanceAt(balances.find((b) => b.currency === cur), es, moves.filter((m) => ids.has(m.goal_id)), today)] as const;
  });
  return <SimuladorCuotas space={space} ret={`/finanzas?espacio=${space}&vista=cuotas`} today={today} currency={rows.length ? mainCurrency(rows, goals) : 'COP'} libre={Object.fromEntries(porMoneda.map(([c, l]) => [c, l]))} saldo={Object.fromEntries(porMoneda.map(([c, , s]) => [c, s]))} />;
}

/* ---------- Ahorro: metas, aportes y retiros ---------- */
function Ahorro({ goals, moves, spaceId, ret }: { goals: Goal[]; moves: Move[]; spaceId: string; ret: string }) {
  const saved = (id: string) => moves.filter((x) => x.goal_id === id).reduce((a, x) => a + Number(x.amount), 0);
  const active = goals.filter((x) => !x.done), done = goals.filter((x) => x.done);
  const card = (goal: Goal) => {
    const s = saved(goal.id), pct = goal.target ? Math.min(100, Math.max(0, Math.round((s / goal.target) * 100))) : 0;
    const pm = perMonth(goal.target - s, goal.due_on);
    const last = moves.filter((x) => x.goal_id === goal.id).slice(0, 4);
    return (
      <section className="panel goal-card" key={goal.id}>
        <div className="goal-top">
          <Ring pct={pct} color={COLOR.saving} />
          <div className="goal-txt">
            <h2>{goal.name}</h2>
            <p className="num"><b>{money(s, goal.currency)}</b> <span className="muted">de {money(goal.target, goal.currency)}</span></p>
            <p className="note">{goal.done ? 'Meta cumplida' : s >= goal.target && goal.target > 0 ? 'Ya llegaste a la meta' : goal.due_on ? `Para el ${fmtDate(goal.due_on)} ${goal.due_on.slice(0, 4)}${pm ? ` · guarda ${money(Math.ceil(pm), goal.currency)} al mes` : ''}` : `Te faltan ${money(Math.max(goal.target - s, 0), goal.currency)}`}</p>
          </div>
        </div>
        {!goal.done && (
          <form className="goal-add" action={addSavingMove}>
            <input type="hidden" name="goal" value={goal.id} /><input type="hidden" name="space" value={spaceId} /><input type="hidden" name="return" value={ret} />
            <select className="inp" name="dir" aria-label="Aportar o retirar"><option value="in">Aportar</option><option value="out">Retirar</option></select>
            <input className="inp" name="amount" inputMode="decimal" required placeholder="Valor" aria-label="Valor" />
            <input className="inp" type="date" name="occurred_on" aria-label="Fecha del aporte" />
            <button className="pill mini solid" type="submit">Anotar</button>
          </form>
        )}
        {last.length > 0 && (
          <ul className="goal-moves">
            {last.map((x) => (
              <li key={x.id}>
                <span className="note">{fmtDate(x.occurred_on)}</span>
                <span className="goal-note">{x.note || (Number(x.amount) < 0 ? 'Retiro' : 'Aporte')}</span>
                <b className={'num' + (Number(x.amount) < 0 ? ' fin-neg' : '')}>{Number(x.amount) < 0 ? '− ' : '+ '}{money(Math.abs(Number(x.amount)), goal.currency)}</b>
                <DeleteButton action={deleteSavingMove} fields={{ id: x.id, return: ret }} what="este movimiento" />
              </li>
            ))}
          </ul>
        )}
        <div className="inline goal-actions">
          <form action={setGoalDone}><input type="hidden" name="id" value={goal.id} /><input type="hidden" name="done" value={goal.done ? '0' : '1'} /><input type="hidden" name="return" value={ret} /><button className="link" type="submit">{goal.done ? 'Volver a activar' : 'Marcar como cumplida'}</button></form>
          <DeleteButton action={deleteGoal} fields={{ id: goal.id, return: ret }} what={`la meta «${goal.name}»`} detail="También se borran sus aportes." />
        </div>
      </section>
    );
  };
  const totals: Record<string, number> = {};
  goals.forEach((x) => { totals[x.currency] = (totals[x.currency] ?? 0) + saved(x.id); });
  return (
    <>
      {goals.length > 0 && (
        <div className="stat-row">
          <div className="stat"><span className="label">Ahorrado</span><b className="num">{Object.keys(totals).map((c) => money(totals[c], c)).join(' · ') || '0'}</b><span>en todas tus metas</span></div>
          <div className="stat"><span className="label">Metas activas</span><b className="num">{active.length}</b><span>en curso</span></div>
          <div className="stat"><span className="label">Cumplidas</span><b className="num">{done.length}</b><span>metas</span></div>
          <div className="stat"><span className="label">Aportes</span><b className="num">{moves.filter((x) => Number(x.amount) > 0).length}</b><span>anotados</span></div>
        </div>
      )}
      {active.length ? <div className="goal-grid">{active.map(card)}</div> : <Empty>{goals.length ? 'Todas tus metas están cumplidas.' : 'Crea una meta: un fondo de emergencia, un viaje, un computador. Anota cada aporte y ve cuánto llevas.'}</Empty>}
      <details className="panel add" open={!goals.length}>
        <summary className="link" style={{ fontSize: 14 }}>+ Nueva meta de ahorro</summary>
        <form className="form" action={createGoal}>
          <input type="hidden" name="space" value={spaceId} /><input type="hidden" name="return" value={ret} />
          <div className="two"><label className="field">Nombre<input name="name" required placeholder="Ej.: Fondo de emergencia" /></label><label className="field">Cuánto quieres juntar<input name="target" required inputMode="decimal" placeholder="0" /></label></div>
          <div className="two"><label className="field">Lo que ya tienes ahorrado<input name="saved" inputMode="decimal" placeholder="0" /></label><label className="field">Para cuándo (opcional)<input type="date" name="due_on" /></label></div>
          <div className="two"><label className="field">Moneda<select name="currency"><option value="COP">Pesos (COP)</option><option value="USD">Dólares (USD)</option></select></label><label className="field">Nota<input name="note" /></label></div>
          <button className="pill solid" type="submit" style={{ alignSelf: 'flex-start' }}>Crear meta</button>
        </form>
      </details>
      {done.length > 0 && <><h2 className="label" style={{ marginTop: 6 }}>Cumplidas</h2><div className="goal-grid">{done.map(card)}</div></>}
    </>
  );
}
