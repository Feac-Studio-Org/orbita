export type Proveedor = 'zoho' | 'google' | 'microsoft' | 'imap';
export type Etiqueta = 'trabajo' | 'estudio' | 'personal' | 'otro';

export const ETIQUETAS: [Etiqueta, string][] = [['trabajo', 'Trabajo'], ['estudio', 'Estudio'], ['personal', 'Personal'], ['otro', 'Otra']];
export const PROVEEDOR: Record<Proveedor, string> = { zoho: 'Zoho Mail', google: 'Gmail', microsoft: 'Outlook', imap: 'IMAP' };
export const COLORES = ['#9f8fe8', '#6fc3a8', '#e8b86f', '#e88f8f', '#7fb2e8', '#c9c9c9'];

export type Cuenta = {
  id: string; provider: Proveedor; email: string; label: Etiqueta; name: string; color: string; position: number;
  sync_cursor: Record<string, any>; last_sync: string | null; last_error: string | null;
};

/** Lo único que Órbita guarda de cada correo. */
export type Correo = {
  remote_id: string; folder: string; from_name: string; from_email: string; subject: string; snippet: string;
  sent_at: string; unread: boolean; has_attachments: boolean; web_url: string | null;
};

/** Resultado de leer una cuenta: correos nuevos, dónde quedó, cuáles siguen sin leer en la ventana reciente y, si el proveedor la cambió, la llave nueva. */
export type Lote = { correos: Correo[]; cursor: Record<string, any>; noLeidos?: { desde: string; ids: string[] }; secreto?: object };

/** Un correo tal como lo entrega su cuenta (MIME) y, si el proveedor la cambió, la llave nueva. */
export type Original = { fuente: Buffer; secreto?: object };

/** El correo completo, listo para mostrar. `html` ya viene limpio; si es null, el correo es solo texto. */
export type Contenido = {
  html: string | null; texto: string; para: string; cc: string; responder: string;
  adjuntos: { n: number; nombre: string; tamano: number }[];
};

/** El correo ya no está donde se encontró. */
export const YA_NO_ESTA = 'Este correo ya no está en la cuenta: lo borraron o lo movieron de carpeta.';

export type Regla = { id: string; field: 'from' | 'subject' | 'folder' | 'account'; contains: string; project_id: string; position: number };

/** Primeros días que se traen al conectar una cuenta, y cuántos correos como máximo por carpeta. */
export const DIAS_INICIALES = 30;
export const MAX_POR_CARPETA = 100;
/** Días hacia atrás en los que se mantiene al día el estado de leído. */
export const DIAS_LEIDO = 14;

export function resumen(texto: string) {
  return texto.replace(/\s+/g, ' ').trim().slice(0, 280);
}
