export type Proveedor = 'zoho' | 'google' | 'imap';
export type Etiqueta = 'trabajo' | 'estudio' | 'personal' | 'otro';

export const ETIQUETAS: [Etiqueta, string][] = [['trabajo', 'Trabajo'], ['estudio', 'Estudio'], ['personal', 'Personal'], ['otro', 'Otra']];
export const PROVEEDOR: Record<Proveedor, string> = { zoho: 'Zoho Mail', google: 'Gmail', imap: 'IMAP' };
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

/** Resultado de leer una cuenta: correos nuevos, dónde quedó y cuáles siguen sin leer en la ventana reciente. */
export type Lote = { correos: Correo[]; cursor: Record<string, any>; noLeidos?: { desde: string; ids: string[] } };

export type Regla = { id: string; field: 'from' | 'subject' | 'folder' | 'account'; contains: string; project_id: string; position: number };

/** Primeros días que se traen al conectar una cuenta, y cuántos correos como máximo por carpeta. */
export const DIAS_INICIALES = 30;
export const MAX_POR_CARPETA = 100;
/** Días hacia atrás en los que se mantiene al día el estado de leído. */
export const DIAS_LEIDO = 14;

export function resumen(texto: string) {
  return texto.replace(/\s+/g, ' ').trim().slice(0, 280);
}
