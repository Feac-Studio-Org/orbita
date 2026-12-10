'use client';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { sincronizarBandeja } from '@/lib/bandeja/actions';

const CADA = 3 * 60_000;

/** Trae los correos nuevos al abrir la Bandeja y cada 3 minutos mientras está abierta y visible. */
export function BandejaSync({ ultima }: { ultima: string | null }) {
  const router = useRouter();
  const [estado, setEstado] = useState<{ cuando: number | null; errores: string[] }>({ cuando: ultima ? new Date(ultima).getTime() : null, errores: [] });
  const [pending, start] = useTransition();
  const [, tic] = useState(0);
  const corriendo = useRef(false);

  const revisar = useCallback((forzar: boolean) => {
    if (corriendo.current) return;
    corriendo.current = true;
    start(async () => {
      try {
        const r = await sincronizarBandeja(forzar);
        setEstado({ cuando: Date.now(), errores: r.errores });
        if (r.nuevos || forzar) router.refresh();
      } catch {
        setEstado((e) => ({ ...e, errores: ['No se pudo revisar el correo. Revisa tu conexión.'] }));
      } finally {
        corriendo.current = false;
      }
    });
  }, [router]);

  useEffect(() => {
    revisar(false);
    const id = setInterval(() => { if (document.visibilityState === 'visible') revisar(false); }, CADA);
    const reloj = setInterval(() => tic((n) => n + 1), 30_000);
    return () => { clearInterval(id); clearInterval(reloj); };
  }, [revisar]);

  const hace = estado.cuando ? Math.round((Date.now() - estado.cuando) / 60_000) : null;
  return (
    <div className="bj-sync">
      <span className="note" role="status">
        {pending ? 'Revisando el correo…' : hace === null ? 'Sin revisar todavía' : hace < 1 ? 'Al día' : `Revisado hace ${hace} min`}
      </span>
      <button className="pill mini" type="button" onClick={() => revisar(true)} disabled={pending}>Actualizar</button>
      {estado.errores.map((e) => <p key={e} className="err">{e}</p>)}
    </div>
  );
}
