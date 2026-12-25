import Link from 'next/link';
import { getContext } from '@/lib/data';
import { ViewHead } from '@/components/bits';
import { DeleteButton } from '@/components/delete-button';
import { BotonConectar } from '@/components/bandeja-conectar';
import { actualizarCuenta, agregarImap, aplicarReglas, borrarRegla, crearRegla, quitarCuenta } from '@/lib/bandeja/actions';
import { COLORES, ETIQUETAS, PROVEEDOR, type Cuenta, type Regla } from '@/lib/bandeja/tipos';
import { zohoConfigurado } from '@/lib/bandeja/zoho';
import { PUEDE_ENVIAR } from '@/lib/bandeja/oauth';
import { outlookConfigurado } from '@/lib/bandeja/outlook';
import { googleConfigured } from '@/lib/google';
import { bandejaConfigurada } from '@/lib/bandeja/cifrado';

export const metadata = { title: 'Cuentas de correo' };

const CAMPO: Record<Regla['field'], string> = { from: 'El remitente contiene', subject: 'El asunto contiene', folder: 'La carpeta es o contiene', account: 'Llegó a la cuenta' };

export default async function Cuentas({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, user, projects } = await getContext();
  const [{ data: c }, { data: r }] = await Promise.all([
    supabase.from('mail_accounts').select('id, provider, email, label, name, color, position, last_sync, last_error, can_send').eq('user_id', user.id).order('position'),
    supabase.from('mail_rules').select('id, field, contains, project_id, position').eq('user_id', user.id).order('position'),
  ]);
  const cuentas = (c ?? []) as Cuenta[];
  const reglas = (r ?? []) as Regla[];
  const proyecto = new Map(projects.map((p) => [p.id, p.name]));
  const listo = bandejaConfigurada();

  return (
    <>
      <ViewHead label="Bandeja" title="Cuentas y reglas" text="Conecta todas las cuentas que quieras y agrúpalas en trabajo, estudio o personal. Las reglas le ponen proyecto a cada correo solas.">
        <Link className="pill" href="/bandeja">Volver a la Bandeja</Link>
      </ViewHead>
      {sp.ok && <p className="ok-msg" role="status">{sp.ok}</p>}
      {sp.error && <p className="err" role="alert">{sp.error}</p>}
      {!listo && <p className="err" role="alert">Falta configurar BANDEJA_CLAVE en el servidor: todavía no se pueden conectar cuentas.</p>}

      <section className="panel">
        <div className="panel-head"><h2>Tus cuentas</h2><span className="label">{cuentas.length} conectadas</span></div>
        {cuentas.length ? (
          <div className="bj-cuentas">
            {ETIQUETAS.filter(([k]) => cuentas.some((x) => x.label === k)).map(([k, l]) => (
              <div key={k} className="bj-grupo">
                <span className="label">{l}</span>
                {cuentas.filter((x) => x.label === k).map((x) => (
                  <div key={x.id} className="bj-cuenta">
                    <div className="bj-cuenta-id">
                      <i className="dot" style={{ background: x.color }} />
                      <div><b>{x.name || x.email}</b><span className="muted">{x.name ? `${x.email} · ` : ''}{PROVEEDOR[x.provider]}{x.last_sync ? '' : ' · sin revisar todavía'}</span></div>
                    </div>
                    {x.last_error && <p className="err">{x.last_error}</p>}
                    {PUEDE_ENVIAR(x.provider) && (x.can_send ? <p className="note">Lee y envía. Cada correo sale solo cuando lo revisas y tocas Enviar.</p> : listo && (
                      <form className="inline" action="/api/bandeja/conectar" method="get">
                        <input type="hidden" name="proveedor" value={x.provider} /><input type="hidden" name="etiqueta" value={x.label} /><input type="hidden" name="enviar" value="1" />
                        <BotonConectar proveedor={x.provider as 'zoho' | 'google'} texto="Activar el envío" enviar />
                        <span className="note">Solo lee. Al activarlo, elige la cuenta {x.email}.</span>
                      </form>
                    ))}
                    <form className="inline" action={actualizarCuenta}>
                      <input type="hidden" name="id" value={x.id} />
                      <input className="inp" name="name" defaultValue={x.name} placeholder="Nombre visible, por ejemplo FEAC" maxLength={60} aria-label="Nombre visible" />
                      <select className="inp sm" name="label" defaultValue={x.label} aria-label="Grupo">{ETIQUETAS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
                      <select className="inp sm" name="color" defaultValue={x.color} aria-label="Color">{COLORES.map((col, i) => <option key={col} value={col}>Color {i + 1}</option>)}</select>
                      <button className="pill mini" type="submit">Guardar</button>
                      <DeleteButton action={quitarCuenta} fields={{ id: x.id }} what={`la cuenta ${x.email} de Órbita`} detail="Se borran de Órbita su llave y los correos guardados. En el correo no se borra nada." />
                    </form>
                  </div>
                ))}
              </div>
            ))}
          </div>
        ) : <p className="muted">Todavía no hay cuentas. Conecta la primera abajo.</p>}
      </section>

      <section className="panel">
        <div className="panel-head"><h2>Conectar una cuenta</h2><span className="label">Al conectar, solo lectura</span></div>
        <div className="bj-conectar">
          {([['zoho', 'Zoho Mail', 'Para los correos @feac.app. Se ven todas sus carpetas.', zohoConfigurado()], ['google', 'Gmail', 'Cuentas de Gmail o de Google Workspace, como las de muchas universidades.', googleConfigured()], ['microsoft', 'Outlook', 'Outlook, Hotmail o Live, y correos de empresas o universidades con Microsoft 365.', outlookConfigurado()]] as const).map(([p, t, d, ok]) => (
            <form key={p} className="bj-opcion" action="/api/bandeja/conectar" method="get">
              <input type="hidden" name="proveedor" value={p} />
              <b>{t}</b>
              <span className="muted">{d}</span>
              <select className="inp sm" name="etiqueta" defaultValue={p === 'zoho' ? 'trabajo' : 'personal'} aria-label={`Grupo de la cuenta de ${t}`}>{ETIQUETAS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              {ok && listo ? <BotonConectar proveedor={p} texto={`Conectar ${t}`} /> : <span className="note">Falta configurar {t} en el servidor.</span>}
            </form>
          ))}
          <details className="bj-opcion">
            <summary><b>Otra cuenta (IMAP)</b><span className="muted">Yahoo, iCloud u otro servidor que acepte IMAP con una contraseña de aplicación. Para Outlook usa la opción de arriba.</span></summary>
            <form className="form" action={agregarImap}>
              <input className="inp" name="email" type="email" placeholder="Correo" required aria-label="Correo" />
              <input className="inp" name="pass" type="password" placeholder="Contraseña de aplicación" required autoComplete="off" aria-label="Contraseña de aplicación" />
              <div className="inline">
                <input className="inp" name="host" placeholder="Servidor (opcional, se adivina)" aria-label="Servidor IMAP" />
                <input className="inp sm" name="port" placeholder="993" inputMode="numeric" aria-label="Puerto" />
              </div>
              <div className="inline">
                <input className="inp" name="name" placeholder="Nombre visible (opcional)" maxLength={60} aria-label="Nombre visible" />
                <select className="inp sm" name="label" defaultValue="estudio" aria-label="Grupo">{ETIQUETAS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              </div>
              <p className="note">Órbita prueba la conexión antes de guardar. La contraseña queda cifrada y nunca se muestra.</p>
              {listo ? <button className="pill solid mini" type="submit" style={{ alignSelf: 'flex-start' }}>Conectar</button> : null}
            </form>
          </details>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Reglas de proyecto</h2>
          {reglas.length > 0 && <form action={aplicarReglas}><button className="pill mini" type="submit">Aplicar a los correos guardados</button></form>}
        </div>
        <p className="note">Se revisan en orden y gana la primera que coincide. Los correos que asignas a mano no se cambian.</p>
        {reglas.length > 0 && (
          <div className="bj-reglas">
            {reglas.map((x) => (
              <div key={x.id} className="bj-regla">
                <span>{CAMPO[x.field]} <b>«{x.contains}»</b> → <b>{proyecto.get(x.project_id) ?? 'Proyecto no disponible'}</b></span>
                <DeleteButton action={borrarRegla} fields={{ id: x.id }} what="esta regla" />
              </div>
            ))}
          </div>
        )}
        {projects.length ? (
          <form className="inline" action={crearRegla}>
            <select className="inp sm" name="field" defaultValue="from" aria-label="Qué revisar">{Object.entries(CAMPO).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
            <input className="inp" name="contains" placeholder="Texto, por ejemplo wompi.co" maxLength={120} required aria-label="Texto que debe contener" />
            <select className="inp sm" name="project" required defaultValue="" aria-label="Proyecto">
              <option value="" disabled>Proyecto</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <button className="pill mini" type="submit">Agregar regla</button>
          </form>
        ) : <p className="muted">Las reglas necesitan proyectos.</p>}
      </section>
    </>
  );
}
