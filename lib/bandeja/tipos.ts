export type Proveedor = 'zoho' | 'google' | 'microsoft' | 'imap';
export type Etiqueta = 'trabajo' | 'estudio' | 'personal' | 'otro';

export const ETIQUETAS: [Etiqueta, string][] = [['trabajo', 'Trabajo'], ['estudio', 'Estudio'], ['personal', 'Personal'], ['otro', 'Otra']];
export const PROVEEDOR: Record<Proveedor, string> = { zoho: 'Zoho Mail', google: 'Gmail', microsoft: 'Outlook', imap: 'IMAP' };
export const COLORES = ['#9f8fe8', '#6fc3a8', '#e8b86f', '#e88f8f', '#7fb2e8', '#c9c9c9'];

export type Cuenta = {
  id: string; provider: Proveedor; email: string; label: Etiqueta; name: string; color: string; position: number;
  sync_cursor: Record<string, any>; last_sync: string | null; last_error: string | null; can_send?: boolean;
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

/** Un correo listo para salir. `responde` es el id, en su cuenta, del correo que contesta. */
export type Salida = { de: string; para: string; cc: string; asunto: string; cuerpo: string; responde: string | null };

/** Por decisión de Franed (ORB-46), por ahora solo se envía desde franed@feac.app. Gmail está listo, pero apagado. */
export const PUEDE_ENVIAR = (c: { provider: string; email: string }) => c.provider === 'zoho' && c.email.toLowerCase() === 'franed@feac.app';

/** Se sabe con certeza que el correo no salió. Cualquier otro error al enviar deja la duda. */
export class NoSalio extends Error {}

export type EstadoBorrador = 'draft' | 'sending' | 'sent' | 'failed' | 'unknown';
export type Borrador = {
  id: string; account_id: string; reply_to: string | null; to_addrs: string; cc_addrs: string; subject: string; body: string;
  status: EstadoBorrador; version: number; origin: 'person' | 'assistant'; error: string | null; approved_at: string | null; sent_at: string | null; updated_at: string;
};
export const CAMPOS_BORRADOR = 'id, account_id, reply_to, to_addrs, cc_addrs, subject, body, status, version, origin, error, approved_at, sent_at, updated_at';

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
