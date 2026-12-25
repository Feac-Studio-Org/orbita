import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getContext } from '@/lib/data';
import { ViewHead } from '@/components/bits';
import { CorreoCuerpo } from '@/components/correo-cuerpo';
import { CorreoRedactar } from '@/components/correo-redactar';
import { leerCorreo } from '@/lib/bandeja/contenido';
import { CAMPOS_BORRADOR, type Borrador, type Cuenta } from '@/lib/bandeja/tipos';

export const metadata = { title: 'Redactar' };

type Original = { id: string; account_id: string; from_name: string; from_email: string; subject: string; snippet: string };

/** Correo nuevo, respuesta (?responder=) o un borrador ya empezado (?id=). */
export default async function Redactar({ searchParams }: { searchParams: Promise<{ id?: string; responder?: string }> }) {
  const sp = await searchParams;
  const { supabase, user } = await getContext();
  const { data: c } = await supabase.from('mail_accounts').select('id, provider, email, label, name, color, position, can_send').eq('user_id', user.id).order('position');
  const cuentas = (c ?? []) as Cuenta[];
  let b: Borrador | null = null;
  if (sp.id) {
    const { data } = await supabase.from('mail_drafts').select(CAMPOS_BORRADOR).eq('id', sp.id).in('status', ['draft', 'failed']).maybeSingle();
    if (!data) notFound();
    b = data as Borrador;
  }
  const responde = b?.reply_to ?? sp.responder;
  const { data: m } = responde ? await supabase.from('mail_messages').select('id, account_id, from_name, from_email, subject, snippet').eq('id', responde).eq('user_id', user.id).maybeSingle() : { data: null };
  const original = m as Original | null;
  if (sp.responder && !original) notFound();
  // Hay correos que piden la respuesta en otra dirección: se respeta, y si no se puede leer se usa la del remitente.
  const pedida = original && !b ? await leerCorreo(supabase, user.id, original.id).then((x) => x.responder, () => '') : '';
  const cuenta = cuentas.find((x) => x.id === (b?.account_id ?? original?.account_id)) ?? cuentas.find((x) => x.can_send) ?? cuentas[0];
  return (
    <>
      <ViewHead label="Bandeja" title={original ? 'Responder' : b ? 'Borrador' : 'Correo nuevo'} text="Nada sale sin que lo leas primero en la pantalla siguiente.">
        <div className="inline">
          <Link className="pill" href="/bandeja/borradores">Borradores y enviados</Link>
          <Link className="pill" href={original ? `/bandeja?c=${original.id}` : '/bandeja'}>Volver</Link>
        </div>
      </ViewHead>
      {!cuenta ? <section className="panel"><p className="muted">Primero conecta una cuenta. <Link className="link" href="/bandeja/cuentas">Conectar</Link></p></section> : (
        <div className={original ? 'bj-par' : undefined}>
          <section className="panel">
            <CorreoRedactar key={b?.id ?? responde ?? 'nuevo'} cuentas={cuentas} inicial={{
              id: b?.id, account: cuenta.id, replyTo: original?.id, to: b?.to_addrs ?? (pedida || original?.from_email || ''), cc: b?.cc_addrs ?? '',
              subject: b?.subject ?? (original ? (/^\s*re:/i.test(original.subject) ? original.subject : `Re: ${original.subject}`) : ''), body: b?.body ?? '',
            }} />
          </section>
          {original && (
            <section className="panel" aria-label="Correo que respondes">
              <div className="panel-head"><h2>{original.subject || '(sin asunto)'}</h2><span className="note">{original.from_name || original.from_email}</span></div>
              <CorreoCuerpo id={original.id} asunto={original.subject} inicio={original.snippet} />
            </section>
          )}
        </div>
      )}
    </>
  );
}
