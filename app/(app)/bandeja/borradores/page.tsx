import Link from 'next/link';
import { getContext } from '@/lib/data';
import { ViewHead } from '@/components/bits';
import { CAMPOS_BORRADOR, type Borrador } from '@/lib/bandeja/tipos';

export const metadata = { title: 'Borradores y enviados' };

const fecha = (iso: string) => new Date(iso).toLocaleString('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export default async function Borradores({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, user } = await getContext();
  const [{ data: b }, { data: c }] = await Promise.all([
    supabase.from('mail_drafts').select(CAMPOS_BORRADOR).eq('user_id', user.id).order('updated_at', { ascending: false }).limit(200),
    supabase.from('mail_accounts').select('id, email, name, color').eq('user_id', user.id),
  ]);
  const todos = (b ?? []) as Borrador[];
  const cuenta = new Map((c ?? []).map((x) => [x.id, x]));
  const grupos: [string, Borrador[], string][] = [
    ['Por comprobar', todos.filter((x) => x.status === 'unknown' || x.status === 'sending'), ''],
    ['Borradores', todos.filter((x) => x.status === 'draft' || x.status === 'failed'), 'No hay borradores.'],
    ['Enviados desde Órbita', todos.filter((x) => x.status === 'sent'), 'Todavía no has enviado correos desde Órbita.'],
  ];
  return (
    <>
      <ViewHead label="Bandeja" title="Borradores y enviados" text="Lo que escribes tú y lo que prepara tu IA. Un correo solo sale cuando lo lees y tocas Enviar.">
        <div className="inline">
          <Link className="pill solid" href="/bandeja/redactar">Redactar</Link>
          <Link className="pill" href="/bandeja">Volver a la Bandeja</Link>
        </div>
      </ViewHead>
      {sp.ok && <p className="ok-msg" role="status">{sp.ok}</p>}
      {sp.error && <p className="err" role="alert">{sp.error}</p>}
      {grupos.filter(([, l, vacio]) => l.length || vacio).map(([titulo, lista, vacio]) => (
        <section key={titulo} className="panel bj-lista">
          <div className="panel-head"><h2>{titulo}</h2><span className="num muted">{lista.length}</span></div>
          {lista.length ? (
            <div className="bj-filas">
              {lista.map((x) => (
                <Link key={x.id} className="bj-fila" href={`/bandeja/borradores/${x.id}`}>
                  <i className="dot" style={{ background: cuenta.get(x.account_id)?.color }} title={cuenta.get(x.account_id)?.email} />
                  <span className="bj-de">{x.to_addrs || 'Sin destinatario'}</span>
                  <span className="bj-asunto"><b>{x.subject || '(sin asunto)'}</b><span className="muted"> {x.body.slice(0, 200)}</span></span>
                  <span className="bj-tags">
                    {x.status === 'failed' && <span className="tag">No salió</span>}
                    {x.origin === 'assistant' && <span className="tag v">De tu IA</span>}
                  </span>
                  <span className="bj-cuando num">{fecha(x.sent_at ?? x.updated_at)}</span>
                </Link>
              ))}
            </div>
          ) : <p className="muted tk-empty">{vacio}</p>}
        </section>
      ))}
    </>
  );
}
