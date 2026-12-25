import type { Metadata } from 'next';
import Link from 'next/link';
import { Marco } from '../legal/marco';

export const metadata: Metadata = { title: 'Términos de servicio · Órbita' };
export const dynamic = 'force-static';

export default function Terminos() {
  return (
    <Marco>
      <h1>Términos de servicio</h1>
      <p className="lg-fecha">Vigentes desde el 14 de diciembre de 2026</p>
      <p>Órbita es una plataforma de FEAC Estudio (Cali, Colombia). Al usarla aceptas estos términos.</p>

      <h2>Uso</h2>
      <ul>
        <li>Órbita es para organizar tus proyectos, tareas, horario, finanzas y correo.</li>
        <li>Eres responsable de lo que guardas y de las cuentas que conectas.</li>
        <li>No la uses para actividades ilegales ni para acceder a datos de otras personas.</li>
      </ul>

      <h2>Tus datos</h2>
      <p>Lo que guardas en Órbita es tuyo. El tratamiento de tus datos se explica en la <Link href="/privacidad">política de privacidad</Link>.</p>

      <h2>Servicio</h2>
      <p>Órbita se ofrece tal como está. Trabajamos para que funcione siempre, pero puede haber interrupciones o cambios. FEAC Estudio puede suspender cuentas que incumplan estos términos.</p>

      <h2>Cambios</h2>
      <p>Si estos términos cambian, se publicará aquí la nueva versión con su fecha.</p>

      <h2>Contacto</h2>
      <p>FEAC Estudio · <a href="mailto:contacto@feac.app">contacto@feac.app</a></p>
    </Marco>
  );
}
