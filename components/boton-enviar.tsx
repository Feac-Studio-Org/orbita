'use client';
import { useFormStatus } from 'react-dom';

/** Botón de un formulario que no se puede tocar dos veces. */
export function BotonEnviar({ texto, ocupado, clase = 'pill solid' }: { texto: string; ocupado: string; clase?: string }) {
  const { pending } = useFormStatus();
  return <button className={clase} type="submit" disabled={pending}>{pending ? ocupado : texto}</button>;
}
