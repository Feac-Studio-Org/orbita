import { ViewHead } from '@/components/bits';
import { requireUser } from '@/lib/supabase/server';
import { conectarCrm, quitarCrm } from '@/lib/crm-actions';
import { CRM_URL } from '@/lib/crm';

export const metadata = { title: 'G-gesti CRM' };

export default async function Crm({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { ok, error } = await searchParams;
  const { supabase } = await requireUser();
  const { data } = await supabase.rpc('crm_leer');
  const conectado = !!data;
  return (
    <>
      <ViewHead label="Ajustes" title="Ventas de " accent="G-gesti CRM" text="Mira en Inicio tus oportunidades abiertas y lo que toca hacer hoy. Órbita solo lee: no cambia nada en el CRM ni guarda copia de tus ventas." />
      {ok && <p className="ok-msg" role="status">{ok}</p>}
      {error && <p className="err" role="alert">{error}</p>}
      <section className="panel backup-status">
        <div className="bs-main">
          <span className={'bs-dot' + (conectado ? ' on' : '')} />
          <div><b>{conectado ? 'CRM conectado' : 'CRM sin conectar'}</b><p className="muted">{conectado ? 'Para usar otro token, pégalo abajo: reemplaza al anterior.' : 'Conéctalo con un token de solo lectura.'}</p></div>
        </div>
        {conectado && <form className="bs-side" action={quitarCrm}><button className="pill" type="submit">Desconectar</button></form>}
      </section>
      <section className="panel">
        <div className="panel-head"><h2>{conectado ? 'Cambiar el token' : 'Conectar'}</h2><a className="link" href={`${CRM_URL}/configuracion`} target="_blank" rel="noopener noreferrer">Abrir el CRM</a></div>
        <ol className="muted" style={{ paddingLeft: 22 }}>
          <li>En el CRM, entra a Configuración. En Integraciones, toca «Nuevo token».</li>
          <li>Marca solo dos permisos: <span className="mono">oportunidades:leer</span> y <span className="mono">actividades:leer</span>.</li>
          <li>Cópialo y pégalo aquí. El CRM lo muestra una sola vez.</li>
        </ol>
        <form className="form" action={conectarCrm}>
          <label className="field">Token<input name="token" type="password" autoComplete="off" spellCheck={false} required placeholder="ggcrm_…" /></label>
          <button className="pill solid" type="submit" style={{ alignSelf: 'flex-start' }}>Probar y conectar</button>
        </form>
      </section>
    </>
  );
}
