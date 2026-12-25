import Link from 'next/link';
import { getContext } from '@/lib/data';
import { ViewHead } from '@/components/bits';
import { BandejaSync } from '@/components/bandeja-sync';
import { CorreoCuerpo } from '@/components/correo-cuerpo';
import { asignarProyecto, tareaDesdeCorreo } from '@/lib/bandeja/actions';
import { ETIQUETAS, PROVEEDOR, type Cuenta } from '@/lib/bandeja/tipos';
import { MES } from '@/lib/format';

export const metadata = { title: 'Bandeja' };

type SP = { grupo?: string; cuenta?: string; carpeta?: string; proyecto?: string; q?: string; noleidos?: string; adjuntos?: string; desde?: string; hasta?: string; c?: string; n?: string; ok?: string; error?: string };
type Fila = {
  id: string; account_id: string; folder: string; from_name: string; from_email: string; subject: string; snippet: string;
  sent_at: string; unread: boolean; has_attachments: boolean; web_url: string | null; project_id: string | null; project_manual: boolean;
};

const TZ = 'America/Bogota';
const diaDe = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: TZ });
function cuando(iso: string) {
  const d = new Date(iso);
  if (diaDe(d) === diaDe(new Date())) return d.toLocaleTimeString('es-CO', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
  const [y, m, dd] = diaDe(d).split('-');
  return `${+dd} ${MES[+m - 1]}${y !== diaDe(new Date()).slice(0, 4) ? ` ${y}` : ''}`;
}
const fechaLarga = (iso: string) => new Date(iso).toLocaleString('es-CO', { timeZone: TZ, dateStyle: 'full', timeStyle: 'short' });

export default async function Bandeja({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { supabase, user, projects } = await getContext();
  const { data: filasCuentas } = await supabase.from('mail_accounts').select('id, provider, email, label, name, color, position, last_sync, last_error, can_send').eq('user_id', user.id).order('position');
  const cuentas = (filasCuentas ?? []) as Cuenta[];

  if (!cuentas.length) {
    return (
      <>
        <ViewHead label="Tus correos · solo tú los ves" title="Bandeja" text="Los correos de todas tus cuentas en un solo lugar, con filtros por cuenta, carpeta y proyecto." />
        <section className="panel bj-vacio">
          <b>Todavía no has conectado ninguna cuenta</b>
          <p className="muted">Puedes conectar varias: la del trabajo, la de la universidad y la personal. Al conectarlas Órbita solo lee; el envío se activa aparte, cuenta por cuenta.</p>
          <Link className="pill solid" href="/bandeja/cuentas"><span className="pill__dot" />Conectar una cuenta</Link>
        </section>
      </>
    );
  }

  const grupos = ETIQUETAS.filter(([k]) => cuentas.some((c) => c.label === k));
  const grupo = grupos.some(([k]) => k === sp.grupo) ? sp.grupo! : 'todos';
  const enGrupo = grupo === 'todos' ? cuentas : cuentas.filter((c) => c.label === grupo);
  const cuenta = enGrupo.find((c) => c.id === sp.cuenta);
  const ids = cuenta ? [cuenta.id] : enGrupo.map((c) => c.id);
  const limite = Math.min(Math.max(Number(sp.n) || 100, 100), 1000);
  const texto = (sp.q ?? '').replace(/[,()*%\\]/g, ' ').trim().slice(0, 80);

  let q = supabase.from('mail_messages')
    .select('id, account_id, folder, from_name, from_email, subject, snippet, sent_at, unread, has_attachments, web_url, project_id, project_manual')
    .eq('user_id', user.id).in('account_id', ids).order('sent_at', { ascending: false }).limit(limite + 1);
  if (cuenta && sp.carpeta) q = q.eq('folder', sp.carpeta);
  if (sp.proyecto === 'ninguno') q = q.is('project_id', null);
  else if (sp.proyecto) q = q.eq('project_id', sp.proyecto);
  if (sp.noleidos) q = q.eq('unread', true);
  if (sp.adjuntos) q = q.eq('has_attachments', true);
  if (sp.desde && /^\d{4}-\d{2}-\d{2}$/.test(sp.desde)) q = q.gte('sent_at', `${sp.desde}T00:00:00-05:00`);
  if (sp.hasta && /^\d{4}-\d{2}-\d{2}$/.test(sp.hasta)) q = q.lte('sent_at', `${sp.hasta}T23:59:59-05:00`);
  if (texto) q = q.or(['subject', 'from_name', 'from_email', 'snippet'].map((c) => `${c}.ilike.*${texto}*`).join(','));

  const [{ data: filas }, { data: sinLeer }, { data: carpetasRows }, { data: elegido }, { count: porEnviar }] = await Promise.all([
    q,
    supabase.from('mail_messages').select('account_id').eq('user_id', user.id).eq('unread', true).limit(5000),
    cuenta ? supabase.from('mail_messages').select('folder').eq('account_id', cuenta.id).limit(5000) : Promise.resolve({ data: [] as { folder: string }[] }),
    sp.c ? supabase.from('mail_messages').select('*').eq('id', sp.c).eq('user_id', user.id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from('mail_drafts').select('id', { count: 'exact', head: true }).eq('user_id', user.id).neq('status', 'sent'),
  ]);
  const correos = ((filas ?? []) as Fila[]).slice(0, limite);
  const hayMas = (filas ?? []).length > limite;
  const carpetas = [...new Set((carpetasRows ?? []).map((r) => r.folder))].sort((a, b) => (a === 'Bandeja principal' ? -1 : b === 'Bandeja principal' ? 1 : a.localeCompare(b, 'es')));
  const noLeidosDe = (pred: (c: Cuenta) => boolean) => (sinLeer ?? []).filter((r) => pred(cuentas.find((c) => c.id === r.account_id)!)).length;
  const porId = new Map(cuentas.map((c) => [c.id, c]));
  const proyecto = new Map(projects.map((p) => [p.id, p]));
  const sel = elegido as Fila | null;

  // Enlaces que conservan los filtros actuales.
  const base: Record<string, string | undefined> = { grupo: grupo === 'todos' ? undefined : grupo, cuenta: cuenta?.id, carpeta: cuenta ? sp.carpeta : undefined, proyecto: sp.proyecto, q: texto || undefined, noleidos: sp.noleidos, adjuntos: sp.adjuntos, desde: sp.desde, hasta: sp.hasta };
  const href = (cambios: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...base, ...cambios })) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/bandeja?${s}` : '/bandeja';
  };
  const aqui = href({});
  const filtrosActivos = !!(sp.proyecto || texto || sp.noleidos || sp.adjuntos || sp.desde || sp.hasta);
  // Un correo abierto ocupa toda la página; la lista vuelve igual, con sus filtros.
  if (sel) {
    const c = porId.get(sel.account_id);
    const p = sel.project_id ? proyecto.get(sel.project_id) : undefined;
    const pos = correos.findIndex((m) => m.id === sel.id);
    const abrir = (m: Fila) => `${aqui}${aqui.includes('?') ? '&' : '?'}c=${m.id}`;
    const anterior = pos > 0 ? correos[pos - 1] : undefined, siguiente = pos >= 0 ? correos[pos + 1] : undefined;
    const enSuPagina = `Abrir en ${c && c.provider !== 'imap' ? PROVEEDOR[c.provider] : 'su página'}`;
    return (
      <>
        <div className="view-head">
          <div>
            <div className="label">Bandeja · {c?.name || c?.email} · {sel.folder}</div>
            <h1 className="bj-titulo">{sel.subject || '(sin asunto)'}</h1>
          </div>
          <nav className="inline" aria-label="Moverse entre correos">
            <Link className="pill mini" href={aqui}>Volver a la lista</Link>
            {anterior && <Link className="pill mini" href={abrir(anterior)}>Anterior</Link>}
            {siguiente && <Link className="pill mini" href={abrir(siguiente)}>Siguiente</Link>}
          </nav>
        </div>
        {sp.ok && <p className="ok-msg" role="status">{sp.ok}</p>}
        {sp.error && <p className="err" role="alert">{sp.error}</p>}
        <div className="issue" key={sel.id}>
          <article className="panel bj-correo" aria-label="Correo">
            <header className="bj-remite">
              <span><b>{sel.from_name || sel.from_email}</b>{sel.from_name && <span className="muted"> &lt;{sel.from_email}&gt;</span>}</span>
              <time className="muted" dateTime={sel.sent_at}>{fechaLarga(sel.sent_at)}</time>
            </header>
            <CorreoCuerpo id={sel.id} asunto={sel.subject} inicio={sel.snippet} />
          </article>
          <aside className="bj-lado">
            <section className="panel">
              {c?.can_send && <Link className="pill solid" href={`/bandeja/redactar?responder=${sel.id}`}>Responder</Link>}
              {sel.web_url && <a className={c?.can_send ? 'pill' : 'pill solid'} href={sel.web_url} target="_blank" rel="noopener noreferrer">{enSuPagina}</a>}
              {!c?.can_send && <p className="note">Esta cuenta solo lee: para responder, abre el correo en su página{c && (c.provider === 'zoho' || c.provider === 'google') ? <> o <Link className="link" href="/bandeja/cuentas">activa el envío</Link></> : ''}.</p>}
            </section>
            <section className="panel">
              <div className="panel-head"><h2>Proyecto</h2>{p && !sel.project_manual && <span className="tag v">por regla</span>}</div>
              <form className="form" action={asignarProyecto}>
                <input type="hidden" name="id" value={sel.id} />
                <input type="hidden" name="from" value={abrir(sel)} />
                <select className="inp sm" name="project" defaultValue={sel.project_id ?? ''} aria-label="Proyecto del correo">
                  <option value="">Sin proyecto</option>
                  {projects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
                <button className="pill mini" type="submit">Asignar</button>
              </form>
            </section>
            {projects.length > 0 && (
              <section className="panel">
                <div className="panel-head"><h2>Crear tarea con este correo</h2></div>
                <form className="form" action={tareaDesdeCorreo}>
                  <input type="hidden" name="id" value={sel.id} />
                  <input type="hidden" name="from" value={abrir(sel)} />
                  <input className="inp" name="title" defaultValue={sel.subject} maxLength={300} aria-label="Título de la tarea" />
                  <select className="inp sm" name="project" defaultValue={sel.project_id ?? projects[0].id} aria-label="Proyecto de la tarea">
                    {projects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select>
                  <button className="pill mini" type="submit">Crear tarea</button>
                </form>
              </section>
            )}
          </aside>
        </div>
      </>
    );
  }

  const ultima = cuentas.map((c) => c.last_sync).filter(Boolean).sort().at(-1) ?? null;
  const conError = cuentas.filter((c) => c.last_error);

  return (
    <>
      <ViewHead label="Tus correos · solo tú los ves" title="Bandeja" text="Todas tus cuentas juntas o por separado.">
        <div className="inline">
          <BandejaSync ultima={ultima} />
          <Link className="pill" href="/bandeja/borradores">Borradores y enviados{!!porEnviar && <span className="tab-n">{porEnviar}</span>}</Link>
          <Link className="pill" href="/bandeja/cuentas">Cuentas y reglas</Link>
          <Link className="pill solid" href="/bandeja/redactar">Redactar</Link>
        </div>
      </ViewHead>

      {sp.ok && <p className="ok-msg" role="status">{sp.ok}</p>}
      {sp.error && <p className="err" role="alert">{sp.error}</p>}
      {conError.map((c) => <p key={c.id} className="err" role="alert">{c.email}: {c.last_error} <Link className="link" href="/bandeja/cuentas">Revisar</Link></p>)}

      <nav className="tabs" aria-label="Grupos de cuentas">
        <Link className="tab" href="/bandeja" aria-current={grupo === 'todos' ? 'page' : undefined}>Todos{noLeidosDe(() => true) > 0 && <span className="tab-n">{noLeidosDe(() => true)}</span>}</Link>
        {grupos.map(([k, l]) => {
          const n = noLeidosDe((c) => c.label === k);
          return <Link key={k} className="tab" href={`/bandeja?grupo=${k}`} aria-current={grupo === k ? 'page' : undefined}>{l}{n > 0 && <span className="tab-n">{n}</span>}</Link>;
        })}
      </nav>

      {enGrupo.length > 1 && (
        <div className="bj-chips" aria-label="Cuentas">
          <Link className="chip" href={href({ cuenta: undefined, carpeta: undefined, c: undefined })} aria-current={!cuenta ? 'page' : undefined}>Todas las cuentas</Link>
          {enGrupo.map((c) => (
            <Link key={c.id} className="chip" href={href({ cuenta: c.id, carpeta: undefined })} aria-current={cuenta?.id === c.id ? 'page' : undefined}>
              <i className="dot" style={{ background: c.color }} />{c.name || c.email}
            </Link>
          ))}
        </div>
      )}
      {cuenta && carpetas.length > 1 && (
        <div className="bj-chips" aria-label="Carpetas">
          <Link className="chip" href={href({ carpeta: undefined })} aria-current={!sp.carpeta ? 'page' : undefined}>Todas las carpetas</Link>
          {carpetas.map((f) => <Link key={f} className="chip" href={href({ carpeta: f })} aria-current={sp.carpeta === f ? 'page' : undefined}>{f}</Link>)}
        </div>
      )}

      <form className="bj-filtros panel" action="/bandeja" role="search" aria-label="Filtrar correos">
        {base.grupo && <input type="hidden" name="grupo" value={base.grupo} />}
        {base.cuenta && <input type="hidden" name="cuenta" value={base.cuenta} />}
        {base.carpeta && <input type="hidden" name="carpeta" value={base.carpeta} />}
        <input className="inp bj-q" name="q" defaultValue={texto} placeholder="Buscar por remitente, asunto o texto" aria-label="Buscar en los correos" />
        <select className="inp" name="proyecto" defaultValue={sp.proyecto ?? ''} aria-label="Proyecto">
          <option value="">Todos los proyectos</option>
          <option value="ninguno">Sin proyecto</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <label className="bj-fecha"><span>Desde</span><input className="inp" type="date" name="desde" defaultValue={sp.desde ?? ''} /></label>
        <label className="bj-fecha"><span>Hasta</span><input className="inp" type="date" name="hasta" defaultValue={sp.hasta ?? ''} /></label>
        <label className="bj-check"><input type="checkbox" name="noleidos" value="1" defaultChecked={!!sp.noleidos} />No leídos</label>
        <label className="bj-check"><input type="checkbox" name="adjuntos" value="1" defaultChecked={!!sp.adjuntos} />Con adjuntos</label>
        <div className="inline">
          <button className="pill solid mini" type="submit">Filtrar</button>
          {filtrosActivos && <Link className="link" href={href({ proyecto: undefined, q: undefined, noleidos: undefined, adjuntos: undefined, desde: undefined, hasta: undefined })}>Quitar filtros</Link>}
        </div>
      </form>

      <section className="panel bj-lista">
        <div className="panel-head">
          <h2>{cuenta ? (cuenta.name || cuenta.email) : grupo === 'todos' ? 'Todos los correos' : ETIQUETAS.find(([k]) => k === grupo)?.[1]}{sp.carpeta && cuenta ? ` · ${sp.carpeta}` : ''}</h2>
          <span className="num muted">{correos.length}{hayMas ? '+' : ''}</span>
        </div>
        {correos.length ? (
          <div className="bj-filas">
            {correos.map((m) => {
              const c = porId.get(m.account_id);
              const p = m.project_id ? proyecto.get(m.project_id) : undefined;
              return (
                <Link key={m.id} href={`${aqui}${aqui.includes('?') ? '&' : '?'}c=${m.id}`} className={'bj-fila' + (m.unread ? ' nuevo' : '')}>
                  <i className="dot" style={{ background: c?.color }} title={c?.email} />
                  <span className="bj-de">{m.from_name || m.from_email}</span>
                  <span className="bj-asunto"><b>{m.subject || '(sin asunto)'}</b><span className="muted"> {m.snippet}</span></span>
                  <span className="bj-tags">
                    {m.has_attachments && <span className="tag">Adjunto</span>}
                    {(!cuenta || !sp.carpeta) && <span className="tag">{m.folder}</span>}
                    {p && <span className="tag v">{p.key}</span>}
                  </span>
                  <span className="bj-cuando num">{cuando(m.sent_at)}</span>
                </Link>
              );
            })}
          </div>
        ) : <p className="muted tk-empty">{filtrosActivos ? 'Ningún correo cumple esos filtros.' : 'No hay correos guardados todavía. Si acabas de conectar la cuenta, espera a que termine la primera revisión.'}</p>}
        {hayMas && <Link className="pill mini" href={href({ n: String(limite + 100) })} style={{ alignSelf: 'center' }}>Ver más</Link>}
      </section>
    </>
  );
}
