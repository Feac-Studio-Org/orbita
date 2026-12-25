import type { Metadata } from 'next';
import Link from 'next/link';
import { Marco } from '../legal/marco';

export const metadata: Metadata = { title: 'Política de privacidad · Órbita' };
export const dynamic = 'force-static';

export default function Privacidad() {
  return (
    <Marco>
      <h1>Política de privacidad</h1>
      <p className="lg-fecha">Vigente desde el 14 de diciembre de 2026</p>
      <p>Órbita es una plataforma de organización personal y de trabajo hecha por FEAC Estudio (Cali, Colombia). Esta página explica qué datos guarda, para qué y cómo puedes borrarlos.</p>

      <h2>Qué datos guardamos</h2>
      <ul>
        <li>Tu cuenta: correo y nombre.</li>
        <li>Lo que tú escribes en Órbita: proyectos, tareas, notas, horario, finanzas y mensajes.</li>
        <li>Si conectas un correo (Gmail, Zoho u otro): remitente, asunto, un fragmento inicial, fecha, carpeta y si está leído o no. El correo completo y sus adjuntos se piden a tu cuenta cuando los abres y no se guardan.</li>
        <li>Si activas el envío en una cuenta: los correos que escribes en Órbita (destinatarios, asunto y texto), para que tengas tus borradores y el registro de lo que enviaste.</li>
        <li>Si conectas Google Calendar o Google Drive: los eventos y los archivos que Órbita crea o muestra para ti.</li>
      </ul>

      <h2>Datos de Google</h2>
      <p>Órbita pide a Google solo los permisos necesarios: leer el correo (gmail.readonly) para mostrarlo en tu Bandeja; enviar correo (gmail.send), solo si activas el envío en esa cuenta y solo los correos que revisas y apruebas uno por uno; ver y crear eventos de tu calendario, y acceder solo a los archivos de Drive que crea Órbita (drive.file).</p>
      <p>El uso y la transferencia a cualquier otra aplicación de la información recibida de las APIs de Google cumplen la <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Política de datos de usuario de los servicios de API de Google</a>, incluidos los requisitos de Uso limitado. En concreto:</p>
      <ul>
        <li>Los datos de Google se usan solo para mostrarte tu información dentro de Órbita.</li>
        <li>No se venden, no se usan para publicidad y no se comparten con terceros.</li>
        <li>No se usan para entrenar modelos de inteligencia artificial.</li>
        <li>Nadie los lee, salvo con tu permiso, por seguridad o porque la ley lo exija.</li>
      </ul>

      <h2>Cómo se protegen</h2>
      <p>Las llaves de acceso a tus cuentas se guardan cifradas. Los datos viven en Supabase y Vercel, con conexiones cifradas, y cada usuario solo puede ver lo suyo.</p>

      <h2>Cómo borrarlos</h2>
      <p>Puedes desconectar cualquier cuenta desde Órbita en cualquier momento: se borran sus llaves y sus correos. También puedes quitar el acceso desde <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">la configuración de tu cuenta de Google</a>. Para borrar tu cuenta de Órbita entera, escribe a <a href="mailto:contacto@feac.app">contacto@feac.app</a>.</p>

      <h2>Contacto</h2>
      <p>FEAC Estudio · <a href="mailto:contacto@feac.app">contacto@feac.app</a>. Ver también los <Link href="/terminos">términos de servicio</Link>.</p>
    </Marco>
  );
}
