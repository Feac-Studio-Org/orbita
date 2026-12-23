'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Contenido } from '@/lib/bandeja/tipos';

// Los correos ya abiertos se quedan en memoria mientras la app siga abierta: volver a uno es inmediato.
const abiertos = new Map<string, Contenido>();

const tamano = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`);

/** El correo completo: destinatarios, adjuntos y contenido. Se pide a la cuenta al abrirlo. */
export function CorreoCuerpo({ id, asunto, inicio }: { id: string; asunto: string; inicio: string }) {
  const [c, setC] = useState<Contenido | null>(() => abiertos.get(id) ?? null);
  const [error, setError] = useState('');
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    if (abiertos.has(id)) return;
    const corte = new AbortController();
    (async () => {
      try {
        const r = await fetch(`/api/bandeja/correo/${id}`, { signal: corte.signal });
        const d = r.redirected ? { error: 'Tu sesión se cerró. Vuelve a entrar.' } : ((await r.json()) as Contenido & { error?: string });
        if (d.error) return setError(d.error);
        if (abiertos.size > 40) abiertos.delete(abiertos.keys().next().value!);
        abiertos.set(id, d as Contenido);
        setC(d as Contenido);
      } catch {
        if (!corte.signal.aborted) setError('No se pudo traer el correo. Revisa tu conexión.');
      }
    })();
    return () => corte.abort();
  }, [id, intento]);

  if (error) {
    return (
      <div className="bj-falla">
        <p className="err" role="alert">{error}</p>
        <button className="pill mini" type="button" onClick={() => { setError(''); setIntento((n) => n + 1); }}>Reintentar</button>
        {inicio && <p className="bj-plano">{inicio}…</p>}
      </div>
    );
  }
  if (!c) {
    return (
      <div className="cargando" role="status" aria-label="Trayendo el correo">
        <i style={{ height: 14, width: '46%' }} /><i style={{ height: 220 }} />
      </div>
    );
  }
  const quienes = ([['Para', c.para], ['Con copia', c.cc], ['Responder a', c.responder]] as const).filter(([, v]) => v);
  return (
    <>
      {quienes.length > 0 && <dl className="bj-para">{quienes.map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      {c.adjuntos.length > 0 && (
        <div className="bj-adjuntos" aria-label="Adjuntos">
          {c.adjuntos.map((a) => (
            <a key={a.n} className="bj-adjunto" href={`/api/bandeja/correo/${id}/adjunto/${a.n}`} download={a.nombre} title={`Descargar ${a.nombre}`}>
              <span>{a.nombre}</span><small>{tamano(a.tamano)}</small>
            </a>
          ))}
        </div>
      )}
      {c.html ? <Marco html={c.html} titulo={asunto || 'Correo'} /> : <div className="bj-plano">{c.texto ? conEnlaces(c.texto) : 'Este correo no trae texto.'}</div>}
    </>
  );
}

/** Direcciones web del texto como enlaces, sin el punto o la coma final. */
function conEnlaces(t: string) {
  return t.split(/(https?:\/\/[^\s<>"']*[^\s<>"'.,;:!?)\]])/g).map((x, i) => (i % 2 ? <a key={i} href={x} target="_blank" rel="noopener noreferrer">{x}</a> : x));
}

/**
 * Correo con diseño, en un marco aislado: sin `allow-scripts` no se ejecuta nada de lo que traiga, y la política de contenido
 * solo deja cargar imágenes. `allow-same-origin` es para poder medir su alto desde aquí.
 */
function Marco({ html, titulo }: { html: string; titulo: string }) {
  const marco = useRef<HTMLIFrameElement>(null);
  const [alto, setAlto] = useState(240);
  const doc = useMemo(() => `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; font-src data:">
<meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width"><base target="_blank">
<style>html{background:#fff}body{margin:0;padding:20px;font:15px/1.6 system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#1b1a1f;overflow-wrap:break-word}img:not([height]){max-width:100%;height:auto}pre{white-space:pre-wrap}blockquote{margin:0 0 0 8px;padding-left:12px;border-left:2px solid #d9d6e0}</style>
</head><body>${html}</body></html>`, [html]);

  useEffect(() => {
    const m = marco.current;
    if (!m) return;
    // El marco toma el alto del correo, y los correos más anchos que la pantalla se reducen: nada se desplaza por dentro ni hacia los lados.
    const medir = () => {
      const raiz = m.contentDocument?.documentElement, cuerpo = m.contentDocument?.body;
      if (!raiz || !cuerpo?.childNodes.length) return;
      cuerpo.style.zoom = '1';
      if (raiz.scrollWidth > m.clientWidth + 1) cuerpo.style.zoom = String(m.clientWidth / raiz.scrollWidth);
      setAlto(Math.ceil(raiz.getBoundingClientRect().height));
    };
    // Mientras llegan las imágenes el alto cambia. Se mide desde aquí porque dentro del marco no corre nada.
    let ancho = 0;
    const reloj = setInterval(medir, 250);
    const parar = () => { medir(); clearInterval(reloj); };
    m.addEventListener('load', parar);
    const tope = setTimeout(parar, 20_000);
    const tamanos = new ResizeObserver(() => { if (m.clientWidth !== ancho) { ancho = m.clientWidth; medir(); } });
    tamanos.observe(m);
    return () => { clearInterval(reloj); clearTimeout(tope); m.removeEventListener('load', parar); tamanos.disconnect(); };
  }, [doc]);

  return <iframe ref={marco} className="bj-marco" title={titulo} sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" srcDoc={doc} style={{ height: alto }} />;
}
