'use client';
import { useEffect, useState, type MouseEvent } from 'react';
import { useRouter } from 'next/navigation';
import { paseNavegador } from '@/lib/bandeja/actions';

/**
 * Botón "Conectar". En la web envía el formulario como siempre. En la app de escritorio abre la conexión
 * en el navegador del sistema (donde ya están abiertas las cuentas) y, al volver a la app, recarga la lista.
 */
export function BotonConectar({ proveedor, texto, enviar = false }: { proveedor: 'zoho' | 'google' | 'microsoft'; texto: string; enviar?: boolean }) {
  const router = useRouter();
  const [esperando, setEsperando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!esperando) return;
    const volver = () => router.refresh();
    window.addEventListener('focus', volver);
    return () => window.removeEventListener('focus', volver);
  }, [esperando, router]);

  async function clic(e: MouseEvent<HTMLButtonElement>) {
    if (!(window as { orbitaDesktop?: unknown }).orbitaDesktop) return; // web: el formulario sigue su curso
    e.preventDefault();
    setError('');
    const grupo = String(new FormData(e.currentTarget.form!).get('etiqueta') ?? 'personal');
    const r = await paseNavegador(proveedor, grupo, enviar);
    if ('error' in r) { setError(r.error ?? ''); return; }
    window.open(new URL(r.ruta, window.location.origin).toString(), '_blank');
    setEsperando(true);
  }

  return (
    <>
      <button className={enviar ? 'pill mini' : 'pill solid mini'} type="submit" onClick={clic}>{texto}</button>
      {esperando && <span className="note" role="status">Sigue en tu navegador: elige la cuenta y acepta. Al volver aquí aparece en la lista.</span>}
      {error && <span className="err" role="alert">{error}</span>}
    </>
  );
}
