import Link from 'next/link';
import { getContext } from '@/lib/data';
import { ViewHead } from '@/components/bits';
import { AvisosDispositivo } from '@/components/avisos-dispositivo';
import { saveModules } from '@/lib/actions';

export const metadata = { title: 'Ajustes' };

const TOOLS = [
  ['tasks', 'Tareas', 'Pendientes con fecha límite y recordatorios, organizados en listas.'],
  ['habits', 'Hábitos', 'Hábitos diarios o semanales, solos o en grupo.'],
  ['projects', 'Proyectos', 'Espacios de equipo con tableros, documentos y, si los activas por proyecto, sprints y épicas.'],
  ['goals', 'Metas', 'Lo que quieres lograr, con fecha y avance, y las tareas y hábitos que la empujan.'],
  ['notes', 'Notas', 'Apuntes, ideas y listas largas, por carpetas.'],
  ['review', 'Revisión', 'Cumplimiento de tareas, hábitos, horario y metas por día, semana o el rango que elijas. Aviso los domingos a las 6 p. m.'],
] as const;

const MODS = [
  ['messages', 'Mensajes', 'Conversaciones directas y canales por espacio. Si trabajas solo, apágalo.'],
  ['finance', 'Finanzas', 'Gastos, suscripciones e ingresos, separados por espacio y por proyecto.'],
  ['assistant', 'Asistente (MCP)', 'Conecta la IA que ya usas: le hablas en su app y ella lee y actualiza tus espacios.'],
  ['mail', 'Bandeja de correo', 'Los correos de tus cuentas (trabajo, estudio, personal) en Órbita, con filtros por cuenta, carpeta y proyecto.'],
  ['calendar', 'Calendario', 'Semana con tu horario y, si lo conectas, Google Calendar.'],
  ['bases', 'Bases de datos propias', 'Tablas a tu medida en tu espacio personal.'],
] as const;

export default async function Settings({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const { ok } = await searchParams;
  const { spaces, modules } = await getContext();
  const own = spaces.filter((s) => s.role === 'owner');
  return (
    <>
      <ViewHead label="Tu cuenta" title="Ajustes" text="Activa solo lo que usas. Lo que apagas desaparece de la barra sin borrar sus datos." />
      {ok && <p className="ok-msg" role="status">{ok}</p>}
      <AvisosDispositivo />
      <Link href="/ajustes/copia" className="panel backup-link">
        <div><b>Copia en Google Drive</b><span className="muted">Elige qué espacios y proyectos se guardan en tu Drive, en carpetas.</span></div>
        <span className="link">Configurar</span>
      </Link>
      <Link href="/ajustes/crm" className="panel backup-link">
        <div><b>Ventas de G-gesti CRM</b><span className="muted">Mira en Inicio tus oportunidades abiertas y las actividades del día.</span></div>
        <span className="link">Configurar</span>
      </Link>
      <form className="form" action={saveModules}>
        <section className="panel">
          <div className="panel-head"><h2>Herramientas</h2><span className="label">Úsalas juntas o por separado</span></div>
          <div>{TOOLS.map(([k, t, d]) => (
            <label key={k} className="toggle-row"><div><b>{t}</b><span>{d}</span></div><input type="checkbox" name={k} defaultChecked={modules[k]} style={{ accentColor: 'var(--violet)', width: 18, height: 18 }} /></label>
          ))}</div>
        </section>
        <section className="panel">
          <div className="panel-head"><h2>Extras</h2></div>
          <div>{MODS.map(([k, t, d]) => (
            <label key={k} className="toggle-row"><div><b>{t}</b><span>{d}</span></div><input type="checkbox" name={k} defaultChecked={modules[k]} style={{ accentColor: 'var(--violet)', width: 18, height: 18 }} /></label>
          ))}</div>
        </section>
        {own.some((s) => s.kind !== 'habits') && <section className="panel">
          <div className="panel-head"><h2>Por espacio</h2><span className="label">Solo los espacios donde eres dueño</span></div>
          {own.filter((s) => s.kind !== 'habits').map((s) => (
            <div key={s.id}>
              <input type="hidden" name="space" value={s.id} />
              <span className="label">{s.name}</span>
              {(s.kind === 'personal' ? [['finance', 'Finanzas personales', 'Tus gastos, aparte de los de cualquier espacio.']] : [
                ['portfolio', 'Portafolio', 'Resumen de todos los proyectos del espacio.'],
                ['finance', 'Finanzas del espacio', 'Costos del espacio y de cada proyecto.'],
                ['members', 'Miembros y roles', 'Quién ve cada proyecto.'],
              ]).map(([k, t, d]) => (
                <label key={k} className="toggle-row"><div><b>{t}</b><span>{d}</span></div><input type="checkbox" name={`${s.id}:${k}`} defaultChecked={(s.modules as any)[k] !== false && (k !== 'portfolio' || !!s.modules.portfolio)} style={{ accentColor: 'var(--violet)', width: 18, height: 18 }} /></label>
              ))}
            </div>
          ))}
        </section>}
        <button className="pill solid" type="submit" style={{ alignSelf: 'flex-start' }}>Guardar ajustes</button>
      </form>
    </>
  );
}
