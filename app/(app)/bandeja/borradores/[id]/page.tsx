import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getContext } from '@/lib/data';
import { BorradorRevision } from '@/components/correo-revision';
import { CAMPOS_BORRADOR, type Borrador, type Cuenta } from '@/lib/bandeja/tipos';

export const metadata = { title: 'Revisar correo' };

export default async function Revisar({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { supabase } = await getContext();
  const { data } = await supabase.from('mail_drafts').select(CAMPOS_BORRADOR).eq('id', id).maybeSingle();
  if (!data) notFound();
  const b = data as Borrador;
  const { data: c } = await supabase.from('mail_accounts').select('id, provider, email, name, color, can_send').eq('id', b.account_id).single();
  return (
    <>
      <div className="view-head">
        <div>
          <div className="label">Bandeja · {b.status === 'sent' ? 'Enviado desde Órbita' : 'Así va a salir'}</div>
          <h1 className="bj-titulo">{b.subject || '(sin asunto)'}</h1>
        </div>
        <nav className="inline"><Link className="pill mini" href="/bandeja/borradores">Borradores y enviados</Link></nav>
      </div>
      {sp.ok && <p className="ok-msg" role="status">{sp.ok}</p>}
      {sp.error && <p className="err" role="alert">{sp.error}</p>}
      <BorradorRevision b={b} cuenta={c as Pick<Cuenta, 'email' | 'provider' | 'can_send'>} ahora={Date.now()} />
    </>
  );
}
