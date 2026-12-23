'use client';
import { useState } from 'react';
import { createInstallment } from '@/lib/actions';
import { addMonths, cuotas, leerValor } from '@/lib/finanzas';
import { fmtDate, money } from '@/lib/format';

const pct = (n: number) => `${(n * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`;

/** Cuánto cuesta de verdad una compra a cuotas y cómo deja las finanzas del espacio. Nada se guarda hasta anotarla. */
export function SimuladorCuotas({ space, ret, today, currency, libre, saldo }: {
  space: string; ret: string; today: string; currency: string;
  /** Por moneda: lo que queda cada mes entre ingresos y gastos fijos, y el saldo de hoy (si se anotó). */
  libre: Record<string, { ingresos: number; gastos: number }>; saldo: Record<string, number | null>;
}) {
  const [cur, setCur] = useState(currency);
  const [que, setQue] = useState('');
  const [precio, setPrecio] = useState('');
  const [num, setNum] = useState('');
  const [cuota, setCuota] = useState('');
  const [primera, setPrimera] = useState(addMonths(today, 1));

  // Al salir del campo se ponen los puntos de miles, para leer bien lo que se escribió.
  const orden = (v: string, set: (x: string) => void) => { const n = leerValor(v); if (n > 0) set(n.toLocaleString('es-CO', { maximumFractionDigits: 2 })); };
  const p = leerValor(precio), n = Number(num), c = leerValor(cuota);
  const r = cuotas(p, n, c);
  const { ingresos, gastos } = libre[cur] ?? { ingresos: 0, gastos: 0 };
  const antes = ingresos - gastos, despues = antes - (r ? c : 0);
  const ultima = r && /^\d{4}-\d{2}-\d{2}$/.test(primera) ? addMonths(primera, n - 1) : null;
  const hoy = saldo[cur] ?? null;
  const veces = r ? r.veces.toLocaleString('es-CO', { maximumFractionDigits: 1 }) : '';

  return (
    <div className="fin-grid sim">
      <section className="panel">
        <div className="panel-head"><h2>La compra</h2><span className="label">No se guarda nada</span></div>
        <div className="form">
          <label className="field">Qué quieres comprar<input value={que} onChange={(e) => setQue(e.target.value)} placeholder="Ej.: Audífonos" /></label>
          <div className="two">
            <label className="field">Precio de contado<input className="num" inputMode="decimal" value={precio} onChange={(e) => setPrecio(e.target.value)} onBlur={() => orden(precio, setPrecio)} placeholder="200.000" /></label>
            <label className="field">Moneda<select value={cur} onChange={(e) => setCur(e.target.value)}><option value="COP">Pesos (COP)</option><option value="USD">Dólares (USD)</option></select></label>
          </div>
          <div className="two">
            <label className="field">Número de cuotas<input className="num" type="number" min={1} max={600} step={1} inputMode="numeric" value={num} onChange={(e) => setNum(e.target.value)} placeholder="36" /></label>
            <label className="field">Valor de cada cuota<input className="num" inputMode="decimal" value={cuota} onChange={(e) => setCuota(e.target.value)} onBlur={() => orden(cuota, setCuota)} placeholder="20.000" /></label>
          </div>
        </div>
        {r ? (
          <div className="hoja" role="table" aria-label="Cuánto cuesta la compra">
            <div className="hoja-total" role="row"><span role="cell">Total pagado</span><b role="cell" className="num">{money(r.total, cur)}</b></div>
            <div className={'hoja-result' + (r.extra > 0 ? ' neg' : '')} role="row"><span role="cell">{r.extra < 0 ? 'Pagas de menos' : 'Pago extra'}</span><b role="cell" className="num">{money(Math.abs(r.extra), cur)}</b></div>
            <div className="hoja-total" role="row"><span role="cell">Veces el precio original</span><b role="cell" className="num">{veces}</b></div>
            {r.mensual !== null && <div className="hoja-total" role="row"><span role="cell">Interés mensual equivalente</span><b role="cell" className="num">{pct(r.mensual)}</b></div>}
            {!!r.anual && <div className="hoja-total" role="row"><span role="cell">Interés efectivo anual</span><b role="cell" className="num">{pct(r.anual)}</b></div>}
          </div>
        ) : <p className="note">Escribe el precio, el número de cuotas y el valor de cada una.</p>}
        {r && r.extra < 0 && <p className="note">Las cuotas suman menos que el precio. Revisa que los valores estén bien.</p>}
      </section>

      <section className="panel">
        <div className="panel-head"><h2>Cómo te afecta</h2><span className="label">Cada mes</span></div>
        <div className="hoja" role="table" aria-label="Efecto en tus finanzas">
          <div className="hoja-total" role="row"><span role="cell">Libre hoy</span><b role="cell" className="num">{money(antes, cur)}</b></div>
          <div className="hoja-total" role="row"><span role="cell">Cuota</span><b role="cell" className="num">{r ? `− ${money(c, cur)}` : '—'}</b></div>
          <div className={'hoja-result' + (despues < 0 ? ' neg' : '')} role="row"><span role="cell">Te quedaría libre</span><b role="cell" className="num">{money(despues, cur)}</b></div>
          {ultima && <div className="hoja-total" role="row"><span role="cell">Hasta</span><b role="cell" className="num">{fmtDate(ultima)} {ultima.slice(0, 4)}</b></div>}
        </div>
        <p className="note">{ingresos ? 'Libre es lo que queda entre tus ingresos fijos y tus gastos fijos. No incluye los gastos variables.' : 'No tienes ingresos fijos anotados en esta moneda: sin ellos no se sabe cuánto te queda libre.'}</p>
        {r && (
          <ul className="sim-notas">
            {ingresos > 0 && antes > 0 && despues >= 0 && <li>La cuota se lleva el {pct(c / antes)} de lo que te queda libre cada mes.</li>}
            {ingresos > 0 && despues < 0 && <li className="fin-neg">{antes < 0 ? 'Tus gastos fijos ya superan tus ingresos fijos, y la cuota lo aumenta.' : 'La cuota no cabe en lo que te queda libre cada mes.'}</li>}
            {r.extra > 0 && r.mesesAhorro < n && <li>Si guardas lo mismo de la cuota, juntas el precio en {r.mesesAhorro} {r.mesesAhorro === 1 ? 'mes' : 'meses'} y no pagas los {money(r.extra, cur)} extra.</li>}
            {r.extra > 0 && hoy !== null && hoy >= p && <li>Tu saldo alcanza para pagarlo de contado: te quedarían {money(hoy - p, cur)}.</li>}
          </ul>
        )}
        {r && r.extra >= 0 && (
          <details className="add sim-anotar">
            <summary className="link" style={{ fontSize: 14 }}>+ La voy a comprar: anotarla como gasto fijo</summary>
            <form className="form" action={createInstallment}>
              <input type="hidden" name="space" value={space} /><input type="hidden" name="return" value={ret} /><input type="hidden" name="currency" value={cur} />
              <input type="hidden" name="price" value={precio} /><input type="hidden" name="count" value={num} /><input type="hidden" name="amount" value={cuota} />
              <div className="two">
                <label className="field">Concepto<input name="concept" required value={que} onChange={(e) => setQue(e.target.value)} placeholder="Ej.: Audífonos" /></label>
                <label className="field">Primera cuota<input type="date" name="first" required value={primera} onChange={(e) => setPrimera(e.target.value)} /></label>
              </div>
              <p className="note">Contará como gasto fijo cada mes y dejará de contar después de la última cuota.</p>
              <button className="pill solid" type="submit" style={{ alignSelf: 'flex-start' }}>Anotar compra</button>
            </form>
          </details>
        )}
      </section>
    </div>
  );
}
