'use client';
import { useEffect, useRef, useState } from 'react';

const MODULES = [
  { k: 'proyectos', t: 'Proyectos', d: 'Tablero, backlog, épicas y sprints por proyecto, ordenados en carpetas. Arrastras una tarjeta y el estado cambia; cada tarea guarda su historial, subtareas y comentarios.', b: ['Sprints con meta y fechas', 'Carpetas y orden a mano', 'Visibilidad por proyecto'],
    i: <><rect x="3" y="4" width="5" height="16" rx="1.5" /><rect x="10" y="4" width="5" height="10" rx="1.5" /><rect x="17" y="4" width="4" height="13" rx="1.5" /></> },
  { k: 'documentos', t: 'Documentos', d: 'La documentación técnica vive junto a su proyecto, en Markdown, con versiones guardadas cada vez que alguien la cambia.', b: ['Páginas por proyecto', 'Versiones automáticas', 'Búsqueda global'],
    i: <><path d="M6 3h8l4 4v14H6Z" /><path d="M14 3v4h4M9 12h6M9 16h6" /></> },
  { k: 'calendario', t: 'Calendario', d: 'Tu semana con clases, bloques, eventos y vencimientos. Conecta Google Calendar y crea bloques que se repiten en los dos lados.', b: ['Google Calendar', 'Bloques semanales', 'App aparte para Android'],
    i: <><rect x="3" y="5" width="18" height="16" rx="2.5" /><path d="M3 10h18M8 3v4M16 3v4" /></> },
  { k: 'habitos', t: 'Tareas y hábitos', d: 'Tus pendientes personales por listas y lo que quieres volver costumbre. Se marcan cada día, solo o en grupo, y ves tu constancia.', b: ['Listas con plazo y recordatorio', 'Hábitos en grupo', 'Racha y semana completa'],
    i: <><rect x="3" y="4" width="18" height="17" rx="3" /><path d="m8 12.5 3 3 5.5-6" /></> },
  { k: 'metas', t: 'Metas y revisión', d: 'Metas con fecha y avance, notas por carpetas y una revisión que compara lo que programaste con lo que cumpliste.', b: ['Metas con número o con tareas', 'Notas con formato', 'Revisión por día, semana o rango'],
    i: <><path d="M5 21V4M5 4h12l-2.5 4L17 12H5" /></> },
  { k: 'finanzas', t: 'Finanzas', d: 'Ingresos, gastos fijos y variables, presupuesto y metas de ahorro. Cada espacio lleva sus cuentas aparte: lo personal no se mezcla con lo del equipo.', b: ['Este mes contra el pasado', 'Aviso antes de pagar la tarjeta', 'Simulador de cuotas'],
    i: <><rect x="3" y="6" width="18" height="13" rx="2.5" /><path d="M3 10h18M16 15h2" /></> },
  { k: 'mensajes', t: 'Mensajes y llamadas', d: 'Mensajes directos y canales por espacio y proyecto, en tiempo real, con llamadas de voz, video y pantalla compartida a un toque.', b: ['Directos y por proyecto', 'Llamadas desde el navegador', 'Avisos en el celular'],
    i: <><path d="M4 5h16v11H9l-5 4Z" /><path d="M8 10h8" /></> },
  { k: 'bandeja', t: 'Bandeja de correo', d: 'Los correos de tus cuentas de trabajo, estudio y personales en un solo lugar, completos y con sus adjuntos. Un correo se vuelve tarea con un toque.', b: ['Gmail, Outlook, Zoho e IMAP', 'Se revisa cada 15 minutos', 'Solo lectura'],
    i: <><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m4 7 8 6 8-6" /></> },
  { k: 'asistente', t: 'Tu IA, conectada', d: 'Órbita no tiene un chat de IA propio: se conecta a la que ya usas por MCP. Tú le hablas en su app, con texto o voz, y ella registra avances, crea tareas y te cuenta tu día en Órbita.', b: ['Claude, ChatGPT y otras', 'Permisos por espacio', 'Registro de todo lo que hace'],
    i: <><path d="M9 3v4M15 3v4M7 7h10v4a5 5 0 0 1-10 0Z" /><path d="M12 16v5" /></> },
];

const WHO = [
  { k: 'Vida personal', t: 'Tu día, organizado', d: 'Tu horario de clases y rutinas, lo que estudias, tus metas y tus gastos, en un espacio que solo ves tú.',
    b: ['Horario semanal con Google Calendar', 'Tareas, hábitos, metas y notas', 'Ingresos, gastos, ahorro y tarjetas'],
    i: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20c1-3.6 3.8-5.5 7-5.5s6 1.9 7 5.5" /></> },
  { k: 'Tu empresa', t: 'Tus proyectos, dirigidos', d: 'Cada producto con su tablero, backlog, épicas y documentación técnica. Ves el avance de todo el portafolio de un vistazo.',
    b: ['Tableros, épicas y sprints por proyecto', 'Documentación con historial de versiones', 'Portafolio con avance, ritmo y gasto'],
    i: <><rect x="3" y="7" width="18" height="13" rx="2.5" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18" /></> },
  { k: 'Equipos y socios', t: 'Los proyectos de otros', d: 'Participa en proyectos donde no eres dueño: ves solo lo que te toca, conversas con el equipo y llevas tus cuentas aparte.',
    b: ['Roles: dueño, socio, miembro e invitado', 'Acceso por proyecto, no por todo', 'Mensajes y llamadas por canal'],
    i: <><circle cx="8" cy="9" r="3" /><circle cx="16.5" cy="9.5" r="2.5" /><path d="M2.5 19c.8-3 3-4.6 5.5-4.6s4.7 1.6 5.5 4.6M14 14.6c2.4-.4 5 1 5.8 4.4" /></> },
];

const WHY: [string, string][] = [
  ['Tareas en un gestor de proyectos', 'Tableros, backlog y épicas'],
  ['Documentos en otra app', 'Documentación junto a su proyecto'],
  ['Horario en el calendario', 'Calendario conectado a tus tareas'],
  ['Cuentas en una hoja de cálculo', 'Finanzas por espacio y proyecto'],
  ['Conversaciones en el chat', 'Canales y llamadas por proyecto'],
  ['Correos en tres bandejas', 'Todas tus cuentas en una sola'],
];

const POINTS: [string, string][] = [
  ['Todo conectado', 'Una tarea sabe a qué proyecto, épica, documento y gasto pertenece.'],
  ['Privado por diseño', 'Cada persona ve solo sus proyectos; la regla vive en la base de datos.'],
  ['Tu IA trabaja contigo', 'Desde su app, Claude o ChatGPT registran avances y crean tareas en Órbita, con permisos.'],
  ['Tus datos son tuyos', 'Copia de seguridad en tu Google Drive, en carpetas por espacio y proyecto.'],
];

const FEATS = [
  { t: 'Gestión de proyectos', b: ['Tablero arrastrable con filtros', 'Backlog, épicas y sprints', 'Subtareas, comentarios e historial', 'Carpetas y orden a mano'] },
  { t: 'Documentación', b: ['Páginas en Markdown por proyecto', 'Versiones guardadas en cada cambio', 'Búsqueda en todo el sistema', 'Importada desde otras herramientas'] },
  { t: 'Tareas personales', b: ['Listas propias, aparte de los proyectos', 'Plazo, hora y recordatorio', 'Pasos dentro de cada tarea', 'Visibles en el calendario'] },
  { t: 'Hábitos y metas', b: ['Hábitos propios o en grupo', 'Racha y constancia por semana', 'Metas con fecha y avance', 'Revisión de lo programado y lo cumplido'] },
  { t: 'Calendario', b: ['Vista semanal de bloques y clases', 'Sincronía con Google Calendar', 'Vencimientos de tareas a la vista', 'Órbita Calendario, app aparte'] },
  { t: 'Notas y bases propias', b: ['Notas con formato y por carpetas', 'Tablas a la medida: materias, lecturas', 'Cada módulo se activa o se oculta', 'Ocultarlo no borra nada'] },
  { t: 'Finanzas', b: ['Ingresos, gastos fijos y variables', 'Presupuesto y metas de ahorro', 'Tarjetas con aviso de pago', 'Simulador de compras a cuotas'] },
  { t: 'Bandeja de correo', b: ['Gmail, Outlook, Zoho e IMAP', 'Correos completos, con adjuntos', 'Reglas que asignan proyecto', 'Tareas desde un correo'] },
  { t: 'Mensajes y llamadas', b: ['Directos y canales por proyecto', 'Mensajes en tiempo real', 'Voz, video y pantalla compartida', 'Avisos en el celular'] },
  { t: 'Portafolio', b: ['Avance por proyecto', 'Tareas cerradas por semana', 'Carga de cada persona', 'Gasto mensual del espacio'] },
  { t: 'Asistente por MCP', b: ['Claude, ChatGPT y otras IA', 'Le hablas en su app; ella actúa en Órbita', 'Permisos por espacio', 'Registro de todo lo que hace'] },
  { t: 'Apps y respaldo', b: ['Windows, Mac, Linux y Android', 'Modo sin conexión en el celular', 'Copia en Google Drive', 'Tú eliges qué se respalda'] },
];

/* Pantallas reales de Órbita, con datos de ejemplo. */
const VISTAS = [
  { k: 'inicio', t: 'Empiezas por tu día', d: 'Tareas, hábitos, horario y lo que vence pronto, en una sola pantalla.' },
  { k: 'tablero', t: 'Cada proyecto en su tablero', d: 'Lo que falta, lo que está en curso y lo que ya quedó, con responsable y fecha.' },
  { k: 'docs', t: 'Con su documentación al lado', d: 'Lo que se decidió queda escrito en el mismo proyecto, versión por versión.' },
  { k: 'calendario', t: 'La semana completa', d: 'Clases, trabajo, rutinas y fechas de entrega, sin cambiar de aplicación.' },
  { k: 'habitos', t: 'Lo que quieres volver costumbre', d: 'Marcas cada día y ves la semana entera.' },
  { k: 'finanzas', t: 'Y tus cuentas claras', d: 'Cuánto entró, cuánto salió y cuánto queda, comparado con el mes pasado.' },
];

function Icon({ children, size = 22 }: { children: React.ReactNode; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
}

/* ---------- Cielo: tres capas de estrellas con paralaje al bajar ---------- */
function Sky() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0, h = 0, dpr = 1, raf = 0, last = 0;
    type Star = { x: number; y: number; r: number; z: number; p: number };
    let stars: Star[] = [];
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = innerWidth; h = innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.min(420, Math.round((w * h) / 4200));
      stars = Array.from({ length: n }, () => {
        const z = Math.random();
        return { x: Math.random() * w, y: Math.random() * h, r: 0.3 + z * 1.25, z, p: Math.random() * Math.PI * 2 };
      });
    };
    const draw = (t: number) => {
      const sy = scrollY;
      ctx.clearRect(0, 0, w, h);
      for (const s of stars) {
        const y = (((s.y - sy * (0.04 + s.z * 0.22)) % h) + h) % h;
        const tw = reduce ? 1 : 0.65 + 0.35 * Math.sin(t / 900 + s.p);
        ctx.globalAlpha = (0.18 + s.z * 0.6) * tw;
        ctx.fillStyle = s.z > 0.82 ? '#e3c8ff' : '#f4f2f7';
        ctx.beginPath(); ctx.arc(s.x, y, s.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || t - last < 33) return; // ~30 fps es suficiente para un fondo
      last = t;
      draw(t);
    };
    resize();
    addEventListener('resize', resize);
    if (reduce) { draw(0); addEventListener('scroll', () => draw(0), { passive: true }); }
    else raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', resize); };
  }, []);
  return <canvas ref={ref} className="sky" aria-hidden="true" />;
}

/* ---------- Sistema: los módulos giran alrededor del núcleo al bajar ---------- */
function System() {
  const stage = useRef<HTMLDivElement>(null);
  const sats = useRef<(HTMLDivElement | null)[]>([]);
  const [active, setActive] = useState(0);
  useEffect(() => {
    const n = MODULES.length;
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = stage.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const total = r.height - innerHeight;
      const p = Math.min(1, Math.max(0, -r.top / total));
      const step = p * (n - 1);
      const idx = Math.round(step);
      setActive((a) => (a === idx ? a : idx));
      const small = innerWidth < 760;
      const RX = small ? innerWidth * 0.4 : Math.min(innerWidth * 0.3, 430);
      const RY = small ? 70 : 120;
      sats.current.forEach((s, i) => {
        if (!s) return;
        const th = ((90 + (i - step) * (360 / n)) * Math.PI) / 180;
        const depth = Math.sin(th);
        const k = (depth + 1) / 2;
        s.style.transform = `translate3d(${Math.cos(th) * RX}px, ${depth * RY}px, 0) scale(${0.62 + 0.48 * k})`;
        s.style.opacity = String(0.25 + 0.75 * k);
        s.style.zIndex = String(Math.round(k * 100));
        s.dataset.front = String(i === idx);
      });
      el.style.setProperty('--p', p.toFixed(4));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onScroll);
    return () => { removeEventListener('scroll', onScroll); removeEventListener('resize', onScroll); cancelAnimationFrame(raf); };
  }, []);
  const m = MODULES[active];
  return (
    <section className="system" ref={stage} id="sistema" aria-label="Módulos de Órbita">
      <div className="system-pin">
        <div className="system-head">
          <span className="eyebrow">El sistema</span>
          <h2>Todo gira alrededor de <span className="serif">tu trabajo</span></h2>
        </div>
        <div className="orbit-stage">
          <svg className="orbit-path" viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true"><ellipse cx="500" cy="150" rx="495" ry="145" /></svg>
          <div className="core"><img src="/logo.png" alt="" /></div>
          {MODULES.map((x, i) => (
            <div key={x.k} className="sat" ref={(el) => { sats.current[i] = el; }}>
              <span className="sat-ico"><Icon>{x.i}</Icon></span>
              <span className="sat-name">{x.t}</span>
            </div>
          ))}
        </div>
        <div className="system-card" key={m.k}>
          <span className="eyebrow">{String(active + 1).padStart(2, '0')} / {String(MODULES.length).padStart(2, '0')}</span>
          <h3>{m.t}</h3>
          <p>{m.d}</p>
          <ul>{m.b.map((b) => <li key={b}>{b}</li>)}</ul>
        </div>
        <div className="system-progress" aria-hidden="true"><i /></div>
      </div>
    </section>
  );
}

/* ---------- Por dentro: la ventana cambia de pantalla al bajar ---------- */
function Inside() {
  const stage = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = stage.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const p = Math.min(0.999, Math.max(0, -r.top / (r.height - innerHeight)));
      setActive(Math.floor(p * VISTAS.length));
      // La ventana llega acostada y se endereza al quedar fija.
      el.style.setProperty('--e', Math.min(1, Math.max(0, 1 - r.top / innerHeight)).toFixed(3));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onScroll);
    return () => { removeEventListener('scroll', onScroll); removeEventListener('resize', onScroll); cancelAnimationFrame(raf); };
  }, []);
  return (
    <section className="inside" ref={stage} id="por-dentro" aria-label="Órbita por dentro">
      <div className="inside-pin">
        <div className="inside-copy">
          <span className="eyebrow">Por dentro</span>
          <h2>Así se ve <span className="serif">un día en Órbita</span></h2>
          <ol>
            {VISTAS.map((v, i) => <li key={v.k} data-on={i === active}><b>{v.t}</b><div><p>{v.d}</p></div></li>)}
          </ol>
        </div>
        <div className="inside-win">
          <div className="inside-bar" aria-hidden="true"><i /><i /><i /><span>orbita.feac.app</span></div>
          <div className="inside-shots">
            {VISTAS.map((v, i) => <img key={v.k} src={`/bienvenida/${v.k}.webp`} alt={`Órbita: ${v.t}`} loading="lazy" decoding="async" data-pos={i === active ? 'on' : i < active ? 'antes' : 'luego'} />)}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- Aparición en arco al entrar en pantalla ---------- */
function useReveal() {
  useEffect(() => {
    const els = document.querySelectorAll<HTMLElement>('.reveal');
    const io = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.18 });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

function Phone({ src, alt, tilt = 0 }: { src: string; alt: string; tilt?: number }) {
  return (
    <div className="phone" style={{ ['--tilt' as string]: `${tilt}deg` }}>
      <img src={src} alt={alt} loading="lazy" decoding="async" width={600} height={1298} />
    </div>
  );
}

export function Landing() {
  useReveal();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const f = () => setScrolled(scrollY > 40);
    f(); addEventListener('scroll', f, { passive: true });
    return () => removeEventListener('scroll', f);
  }, []);

  return (
    <div className="lp">
      <Sky />
      <div className="nebula" aria-hidden="true" />
      <header className={'lp-nav' + (scrolled ? ' solid' : '')}>
        <a href="#" className="lp-brand"><img src="/logo.png" alt="" /><b>Órbita</b></a>
        <nav>
          <a href="#para-quien">Para quién</a>
          <a href="#por-que">Por qué</a>
          <a href="#por-dentro">Por dentro</a>
          <a href="#funciones">Funciones</a>
          <a href="#ia">Tu IA</a>
          <a href="#movil">Celular</a>
        </nav>
        <a className="btn ghost" href="/login">Entrar</a>
      </header>

      <main>
        {/* Portada */}
        <section className="hero">
          <div className="hero-copy">
            <span className="eyebrow reveal">Un producto de FEAC Estudio</span>
            <h1 className="reveal">Tu vida, tu trabajo<br />y tus equipos, en <span className="serif">órbita</span>.</h1>
            <p className="reveal">Órbita es un solo lugar para organizar tu vida personal, dirigir los proyectos de tu empresa y trabajar en los proyectos de otros. Tareas, hábitos, documentación, calendario, finanzas, correo, mensajes con llamadas y la IA que ya usas, conectados entre sí. En el computador y en el celular.</p>
            <div className="hero-cta reveal">
              <a className="btn solid" href="/login?modo=registro">Crear mi cuenta</a>
              <a className="btn ghost" href="/descargar">Descargar la app</a>
            </div>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="glow" />
            <div className="ring r1"><i /></div>
            <div className="ring r2"><i /></div>
            <div className="ring r3"><i /></div>
            <img className="hero-core" src="/logo.png" alt="" />
          </div>
        </section>

        {/* Para quién */}
        <section className="who" id="para-quien">
          <div className="sec-head">
            <span className="eyebrow reveal">Para quién es</span>
            <h2 className="reveal">Tres mundos, <span className="serif">un solo sistema</span></h2>
            <p className="reveal">La mayoría de herramientas sirven para una cosa. Órbita sirve para todo lo que llevas al tiempo, sin mezclarlo.</p>
          </div>
          <div className="who-grid">
            {WHO.map((w) => (
              <article key={w.t} className="who-card reveal">
                <span className="who-ico"><Icon>{w.i}</Icon></span>
                <span className="eyebrow">{w.k}</span>
                <h3>{w.t}</h3>
                <p>{w.d}</p>
                <ul>{w.b.map((b) => <li key={b}>{b}</li>)}</ul>
              </article>
            ))}
          </div>
        </section>

        {/* Por qué */}
        <section className="why" id="por-que">
          <div className="sec-head">
            <span className="eyebrow reveal">Por qué Órbita</span>
            <h2 className="reveal">Deja de saltar <span className="serif">entre seis apps</span></h2>
            <p className="reveal">Las tareas en una herramienta, los documentos en otra, el horario en otra y las conversaciones en el chat. Nada se habla entre sí y la información se pierde. En Órbita todo vive conectado.</p>
          </div>
          <div className="why-grid">
            {WHY.map(([before, now]) => (
              <div key={now} className="why-row reveal">
                <span className="why-before">{before}</span>
                <span className="why-arrow" aria-hidden="true" />
                <span className="why-now">{now}</span>
              </div>
            ))}
          </div>
          <div className="why-points">
            {POINTS.map(([t, d]) => <div key={t} className="reveal"><b>{t}</b><p>{d}</p></div>)}
          </div>
        </section>

        <System />

        <Inside />

        {/* Funciones */}
        <section className="feats" id="funciones">
          <div className="sec-head">
            <span className="eyebrow reveal">Todo lo que incluye</span>
            <h2 className="reveal">Cada función, <span className="serif">pensada para usarse</span></h2>
          </div>
          <div className="feat-grid">
            {FEATS.map((f) => (
              <article key={f.t} className="feat reveal">
                <h3>{f.t}</h3>
                <ul>{f.b.map((b) => <li key={b}>{b}</li>)}</ul>
              </article>
            ))}
          </div>
        </section>

        {/* IA por MCP */}
        <section className="ai" id="ia">
          <div className="ai-art reveal" aria-hidden="true">
            <div className="ai-ring">
              {['Claude', 'ChatGPT', 'Gemini', 'Cursor', 'Kimi', 'Otra IA'].map((n, i) => (
                <span key={n} className="ai-chip" style={{ ['--a' as string]: `${i * 60}deg` }}><b>{n}</b></span>
              ))}
            </div>
            <img src="/logo.png" alt="" className="ai-core" />
          </div>
          <div className="ai-copy">
            <span className="eyebrow reveal">Asistente por MCP</span>
            <h2 className="reveal">Tu IA, <span className="serif">trabajando en Órbita.</span></h2>
            <p className="reveal">Órbita no tiene un chat de IA propio. Se conecta a la que ya usas, como Claude o ChatGPT. Sigues hablándole en su app, con texto o voz, desde el carro o caminando, y ella consulta y actualiza tu Órbita.</p>
            <ol className="steps reveal">
              <li><b>Conecta</b> la dirección de Órbita como conector en tu IA.</li>
              <li><b>Autoriza</b> con tu cuenta de Órbita. Sin copiar claves.</li>
              <li><b>Pídele</b> en su app: «registra en Órbita que terminé el diseño y crea la tarea de pruebas».</li>
            </ol>
            <p className="note reveal">Usas tu suscripción de siempre: Órbita no cobra por la IA. Tú decides qué espacios ve y qué puede hacer; nunca borra nada y todo lo que hace queda registrado.</p>
          </div>
        </section>

        {/* Espacios */}
        <section className="spaces" id="espacios">
          <div className="spaces-copy">
            <span className="eyebrow reveal">Espacios</span>
            <h2 className="reveal">Cada mundo, <span className="serif">en su propia órbita</span></h2>
            <p className="reveal">Tu vida personal, tu empresa y los proyectos donde eres socio viven separados. Cada persona ve solo los proyectos donde participa; la regla vive en la base de datos, no solo en la pantalla.</p>
            <div className="roles reveal">
              <div><b>Dueño</b><span>Todo el espacio</span></div>
              <div><b>Socio</b><span>Todo, con cuentas aparte</span></div>
              <div><b>Miembro</b><span>Solo sus proyectos</span></div>
              <div><b>Invitado</b><span>Solo lectura</span></div>
            </div>
          </div>
          <div className="spaces-art reveal" aria-hidden="true">
            <div className="srings">
              <div className="orb-r s1" />
              <div className="orb-r s2" />
              <div className="orb-r s3" />
            </div>
            <span className="orb-l l1">Personal</span>
            <span className="orb-l l2">Tu estudio</span>
            <span className="orb-l l3">Socios</span>
          </div>
        </section>

        {/* Celular */}
        <section className="mobile" id="movil">
          <div className="mobile-art reveal">
            <Phone tilt={-8} src="/bienvenida/inicio-cel.webp" alt="El día en Órbita, en el celular" />
            <Phone tilt={6} src="/bienvenida/finanzas-cel.webp" alt="Finanzas de Órbita en el celular" />
          </div>
          <div className="mobile-copy">
            <span className="eyebrow reveal">En el celular</span>
            <h2 className="reveal">Tu órbita, <span className="serif">en el bolsillo</span></h2>
            <p className="reveal">Tu día, tus hábitos, tus cuentas y tus proyectos, con tareas que se crean en segundos y funcionan sin señal. Los avisos te llegan al momento.</p>
            <ul className="checks reveal">
              <li>Crea espacios, proyectos e invita a tu equipo</li>
              <li>Captura rápida, con dictado por voz</li>
              <li>Funciona sin conexión y sincroniza al volver</li>
            </ul>
            <a className="btn solid reveal" href="/descargar">Descargar para celular y computador</a>
          </div>
        </section>

        {/* Cierre */}
        <section className="final">
          <div className="final-orbit" aria-hidden="true"><div className="fo" /><div className="fo b" /></div>
          <h2 className="reveal">Entra en <span className="serif">órbita</span>.</h2>
          <p className="reveal">Crea tu cuenta, trae tus proyectos y conecta tu correo y tu IA en minutos.</p>
          <div className="hero-cta reveal" style={{ justifyContent: 'center' }}>
            <a className="btn solid" href="/login?modo=registro">Crear mi cuenta</a>
            <a className="btn ghost" href="/login">Ya tengo cuenta</a>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <span><img src="/logo.png" alt="" /> Órbita</span>
        <span>Desarrollado por <a href="https://feac.app" target="_blank" rel="noreferrer">FEAC Estudio</a> · Cali, Colombia</span>
      </footer>
    </div>
  );
}
