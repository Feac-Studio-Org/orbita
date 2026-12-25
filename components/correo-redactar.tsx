'use client';
import { startTransition, useActionState } from 'react';
import { guardarBorrador } from '@/lib/bandeja/actions';

type Opcion = { id: string; email: string; name: string; can_send?: boolean };
type Inicial = { id?: string; account: string; to: string; cc: string; subject: string; body: string; replyTo?: string };

/** Escribir o cambiar un borrador. Desde aquí nada se envía: el botón principal lleva a leerlo tal como saldrá. */
export function CorreoRedactar({ cuentas, inicial }: { cuentas: Opcion[]; inicial: Inicial }) {
  // El formulario se envía a mano para que, si algo falla, lo escrito siga ahí.
  const [estado, enviar, ocupado] = useActionState(async (_: { error?: string } | null, f: FormData) => (await guardarBorrador(f)) ?? null, null);
  return (
    <form className="form bj-redactar" onSubmit={(e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      f.set('que', ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value ?? 'guardar');
      startTransition(() => enviar(f));
    }}>
      {inicial.id && <input type="hidden" name="id" value={inicial.id} />}
      {inicial.replyTo && <input type="hidden" name="reply_to" value={inicial.replyTo} />}
      <label className="bj-campo"><span>De</span>
        {inicial.replyTo
          ? <><input type="hidden" name="account" value={inicial.account} /><b>{cuentas.find((c) => c.id === inicial.account)?.email}</b></>
          : (
            <select className="inp" name="account" defaultValue={inicial.account}>
              {cuentas.map((c) => <option key={c.id} value={c.id}>{c.name ? `${c.name} · ${c.email}` : c.email}{c.can_send ? '' : ' (solo lee)'}</option>)}
            </select>
          )}
      </label>
      <label className="bj-campo"><span>Para</span><input className="inp" name="to" defaultValue={inicial.to} autoComplete="off" inputMode="email" placeholder="Varias direcciones, separadas por coma" /></label>
      <label className="bj-campo"><span>Con copia</span><input className="inp" name="cc" defaultValue={inicial.cc} autoComplete="off" inputMode="email" placeholder="Opcional" /></label>
      <label className="bj-campo"><span>Asunto</span><input className="inp" name="subject" defaultValue={inicial.subject} maxLength={300} autoComplete="off" /></label>
      <textarea className="inp bj-texto" name="body" defaultValue={inicial.body} maxLength={50000} aria-label="Mensaje" placeholder="Escribe el mensaje" />
      {estado?.error && <p className="err" role="alert">{estado.error}</p>}
      <div className="inline">
        <button className="pill solid" type="submit" value="revisar" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Revisar antes de enviar'}</button>
        <button className="pill" type="submit" value="guardar" disabled={ocupado}>Guardar borrador</button>
      </div>
    </form>
  );
}
