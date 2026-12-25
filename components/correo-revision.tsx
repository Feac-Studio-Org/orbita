import Link from 'next/link';
import { BotonEnviar } from './boton-enviar';
import { DeleteButton } from './delete-button';
import { borrarBorrador, enviarRevisado, resolverBorrador } from '@/lib/bandeja/actions';
import { PROVEEDOR, PUEDE_ENVIAR, type Borrador, type Cuenta } from '@/lib/bandeja/tipos';

const fecha = (iso: string) => new Date(iso).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'full', timeStyle: 'short' });

/** El correo tal como va a salir y lo que se puede hacer con él. Es el único lugar de Órbita desde donde se envía. */
export function BorradorRevision({ b, cuenta, ahora }: { b: Borrador; cuenta: Pick<Cuenta, 'email' | 'provider' | 'can_send'>; ahora: number }) {
  const datos = ([['De', cuenta.email], ['Para', b.to_addrs || 'Falta el destinatario'], ['Con copia', b.cc_addrs]] as const).filter(([, v]) => v);
  const editable = b.status === 'draft' || b.status === 'failed';
  const enCurso = b.status === 'sending' && ahora - new Date(b.approved_at ?? 0).getTime() < 180_000;
  const listo = !!b.to_addrs && !!b.body.trim();
  return (
    <div className="issue">
      <article className="panel bj-correo" aria-label="Correo">
        <dl className="bj-para bj-sale">{datos.map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <div className="bj-plano">{b.body || 'El correo está vacío.'}</div>
      </article>
      <aside className="bj-lado">
        {editable && (
          <section className="panel">
            {b.origin === 'assistant' && <p className="note"><b>Lo escribió tu IA.</b> Comprueba a quién va y qué dice.</p>}
            {b.status === 'failed' && <p className="err" role="alert">No salió. {b.error}</p>}
            {!cuenta.can_send
              ? <><p className="note">{cuenta.email} solo lee.{PUEDE_ENVIAR(cuenta) ? '' : ' Elige otra cuenta para enviarlo, o cópialo y envíalo desde su página.'}</p>{PUEDE_ENVIAR(cuenta) && <Link className="pill solid" href="/bandeja/cuentas">Activar el envío</Link>}</>
              : listo
                ? <form className="form" action={enviarRevisado}><input type="hidden" name="id" value={b.id} /><input type="hidden" name="version" value={b.version} /><BotonEnviar texto="Enviar ahora" ocupado="Enviando…" /></form>
                : <p className="note">Completa el destinatario y el mensaje para poder enviarlo.</p>}
            <Link className="pill" href={`/bandeja/redactar?id=${b.id}`}>Cambiar algo</Link>
            <div><DeleteButton action={borrarBorrador} fields={{ id: b.id }} what="este borrador" label="Borrar" /></div>
          </section>
        )}
        {enCurso && <section className="panel"><b>Enviando</b><p className="note">Recarga en un momento para ver si salió.</p></section>}
        {!editable && !enCurso && b.status !== 'sent' && (
          <section className="panel">
            <b>No se sabe si salió</b>
            <p className="note">La conexión se cortó antes de la confirmación. Mira la carpeta de enviados en {PROVEEDOR[cuenta.provider]} y dinos qué ves. Órbita no lo reenvía sola, para que no llegue dos veces.</p>
            {([['si', 'Sí salió'], ['no', 'No salió, volver a borrador']] as const).map(([v, t]) => (
              <form key={v} className="form" action={resolverBorrador}><input type="hidden" name="id" value={b.id} /><input type="hidden" name="salio" value={v} /><BotonEnviar texto={t} ocupado="Guardando…" clase="pill" /></form>
            ))}
          </section>
        )}
        {b.status === 'sent' && <section className="panel"><b>Enviado</b><p className="note">{b.sent_at && fecha(b.sent_at)}</p><Link className="pill" href="/bandeja/redactar">Escribir otro</Link></section>}
      </aside>
    </div>
  );
}
