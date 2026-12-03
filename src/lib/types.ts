import type { ContentKind, PageRef } from "./constants";

export type QrCode = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  /** Cliente / instalación (para integradoras que administran planos de varios clientes). */
  client_label: string | null;
  is_active: boolean;
  show_logo: boolean;
  /** Tablero: N° de serie y ubicación (migración 0012). */
  board_serial: string | null;
  board_location: string | null;
  /** Buscador de marquillas encendido en este QR (si el paquete lo incluye). */
  search_enabled: boolean;
  /** «Reportar» encendido en este QR (si el paquete incluye retroalimentación). */
  feedback_enabled: boolean;
  current_version_id: string | null;
  created_at: string;
  updated_at: string;
};

export type QrVersion = {
  id: string;
  qr_id: string;
  kind: ContentKind;
  link_url: string | null;
  body: string | null;
  original_path: string | null;
  original_name: string | null;
  pages: PageRef[];
  searchable: boolean;
  index_path: string | null;
  created_at: string;
};
