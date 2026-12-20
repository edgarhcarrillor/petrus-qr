/** Avisos de técnicos (retroalimentación de terreno). Sirve en cliente y servidor. */

export type ReportStatus = "nuevo" | "leido" | "en_reparacion" | "solucionado" | "spam";

/** Estados que cuentan como aviso abierto (el spam no cuenta). */
export const OPEN_REPORT_STATUSES: ReportStatus[] = ["nuevo", "leido", "en_reparacion"];
export type ReportCategory = "falla" | "dano" | "plano" | "otro";

export type FieldReport = {
  id: string;
  /** null si el QR se borró (el aviso se conserva). */
  qr_id: string | null;
  /** Nombre del plano al dejar el aviso (se muestra si el QR ya no existe). */
  qr_title: string | null;
  owner_id: string;
  version_id: string | null;
  category: ReportCategory;
  board_serial: string | null;
  /** Tablero de la lista del QR con ese serial (migración 0013). */
  board_id: string | null;
  marquilla: string | null;
  page_label: string | null;
  message: string;
  reporter_name: string | null;
  reporter_phone: string | null;
  photo_path: string | null;
  status: ReportStatus;
  owner_note: string | null;
  created_at: string;
  updated_at: string;
};

export const REPORT_STATUS: { key: ReportStatus; label: string }[] = [
  { key: "nuevo", label: "Nuevo" },
  { key: "leido", label: "Leído" },
  { key: "en_reparacion", label: "En reparación" },
  { key: "solucionado", label: "Solucionado" },
];

export const REPORT_STATUS_LABEL = Object.fromEntries(
  [...REPORT_STATUS, { key: "spam", label: "Spam" }].map((s) => [s.key, s.label]),
) as Record<
  ReportStatus,
  string
>;

export const REPORT_CATEGORY: { key: ReportCategory; label: string; hint: string }[] = [
  { key: "falla", label: "Falla", hint: "Algo no funciona: protección operada, equipo apagado, alarma…" },
  { key: "dano", label: "Daño", hint: "Algo roto, suelto, quemado o con riesgo." },
  { key: "plano", label: "Plano no coincide", hint: "Lo instalado no es lo que dice el plano o falta una marquilla." },
  { key: "otro", label: "Otro", hint: "Cualquier otra observación del terreno." },
];

export const REPORT_CATEGORY_LABEL = Object.fromEntries(REPORT_CATEGORY.map((c) => [c.key, c.label])) as Record<
  ReportCategory,
  string
>;

export function isReportStatus(v: unknown): v is ReportStatus {
  return v === "spam" || REPORT_STATUS.some((s) => s.key === v);
}

export function isReportCategory(v: unknown): v is ReportCategory {
  return REPORT_CATEGORY.some((c) => c.key === v);
}

export const REPORT_PHOTO_MAX_BYTES = 2_000_000;
