/** Trabajos de mantenimiento por tablero. Sirve en cliente y servidor. */

export type JobLevel = "menor" | "medio" | "mayor";
export type HoursMode = "24h" | "dia" | "noche";
export type JobStatus = "pendiente" | "realizado" | "parcial" | "no_realizado" | "cancelado";
export type TaskState = "hecho" | "no_aplica" | "pendiente";

export type WorkOrder = {
  id: string;
  owner_id: string;
  qr_id: string | null;
  /** Tablero físico (migración 0013). null = trabajo antiguo o tablero quitado. */
  board_id: string | null;
  qr_title: string | null;
  board_serial: string | null;
  board_location: string | null;
  level: JobLevel;
  instructions: string | null;
  checklist: string[];
  hours_mode: HoursMode;
  status: JobStatus;
  created_by: string | null;
  created_at: string;
  closed_at: string | null;
  done_by: string | null;
  done_phone: string | null;
  results: { task: string; state: TaskState }[] | null;
  tech_comment: string | null;
  before_photos: string[];
  after_photos: string[];
};

const MENOR = [
  "Limpieza de polvo interior y exterior (en seco)",
  "Cerradura, bisagras y manilla funcionando",
  "Hermeticidad: burletes, sellos, prensaestopas y tapas ciegas",
  "Señalética de riesgo e identificación del tablero en su lugar",
  "Plano y QR presentes y legibles",
  "Inspección visual: olor a quemado, decoloración, humedad o plagas",
  "Luces piloto e indicadores funcionando",
];
const MEDIO = [
  "Reapriete de bornes y conexiones (según procedimiento de seguridad)",
  "Temperatura de conexiones y protecciones (termografía si hay cámara)",
  "Medición de tensión y corriente por fase; revisar desbalance",
  "Prueba de diferenciales con botón de test",
  "Continuidad de tierra de protección y estado de la barra de tierra",
  "Ventiladores, filtros y termostato (si tiene ventilación)",
  "Supresor de transientes (DPS) en buen estado",
  "Marquillas presentes y coincidentes con el plano",
];
const MAYOR = [
  "Ordenar, amarrar y peinar el cableado colgando",
  "Retirar conexiones y terminales provisorios; dejar terminales definitivos",
  "Reponer marquillas faltantes según el plano",
  "Reponer tapas, cubrebornes y acrílicos de protección",
  "Dejar el tablero conforme al plano vigente (o informar diferencias)",
  "Reemplazar componentes dañados (con aprobación previa)",
];

export const JOB_LEVELS: { key: JobLevel; label: string; detail: string; tasks: string[] }[] = [
  { key: "menor", label: "Nivel 1 · Menor", detail: "Inspección y limpieza.", tasks: MENOR },
  { key: "medio", label: "Nivel 2 · Medio", detail: "Preventivo con mediciones. Incluye el nivel 1.", tasks: [...MENOR, ...MEDIO] },
  { key: "mayor", label: "Nivel 3 · Mayor", detail: "Normalización según plano. Incluye los niveles 1 y 2.", tasks: [...MENOR, ...MEDIO, ...MAYOR] },
];

export const JOB_LEVEL_LABEL = Object.fromEntries(JOB_LEVELS.map((l) => [l.key, l.label])) as Record<JobLevel, string>;

export const HOURS_MODES: { key: HoursMode; label: string }[] = [
  { key: "24h", label: "24 horas" },
  { key: "dia", label: "Diurno (08:00–20:00)" },
  { key: "noche", label: "Nocturno (20:00–08:00)" },
];
export const HOURS_MODE_LABEL = Object.fromEntries(HOURS_MODES.map((h) => [h.key, h.label])) as Record<HoursMode, string>;

export const JOB_STATUS_LABEL: Record<JobStatus, string> = {
  pendiente: "Pendiente",
  realizado: "Realizado",
  parcial: "Realizado parcial",
  no_realizado: "No realizado",
  cancelado: "Cancelado",
};

export const TASK_STATE_LABEL: Record<TaskState, string> = {
  hecho: "Hecho",
  no_aplica: "No aplica",
  pendiente: "Pendiente",
};

export const isJobLevel = (v: unknown): v is JobLevel => JOB_LEVELS.some((l) => l.key === v);
export const isHoursMode = (v: unknown): v is HoursMode => HOURS_MODES.some((h) => h.key === v);

/** Abiertos para el técnico; los demás ya se cerraron. */
export const OPEN_STATUSES: JobStatus[] = ["pendiente"];
/** «No hechos» para exportar al jefe de mantenimiento. */
export const NOT_DONE_STATUSES: JobStatus[] = ["pendiente", "parcial", "no_realizado"];

export const JOB_PHOTOS_MAX = 4;
export const JOB_PHOTO_MAX_BYTES = 1_200_000;

// ─── Horas transcurridas según el horario (hora de Chile) ──────────────────

const TZ = "America/Santiago";
const parts = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** Minutos que la hora de Chile está adelantada respecto de UTC en ese instante. */
function offsetMin(ms: number) {
  const p = Object.fromEntries(parts.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
}

/** Instante UTC de una hora local de Chile (y-m-d h:00). */
function chileToUtc(y: number, m: number, d: number, h: number) {
  const guess = Date.UTC(y, m - 1, d, h);
  let t = guess - offsetMin(guess) * 60000;
  t = guess - offsetMin(t) * 60000;
  return t;
}

/** Fecha local (Chile) de un instante. */
function chileDate(ms: number) {
  const p = Object.fromEntries(parts.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day };
}

const WINDOWS: Record<Exclude<HoursMode, "24h">, [number, number][]> = {
  dia: [[8, 20]],
  noche: [[0, 8], [20, 24]],
};

/**
 * Horas entre dos instantes contando solo el horario elegido:
 * 24 h = horas corridas; diurno = solo de 08 a 20; nocturno = de 20 a 08.
 */
export function elapsedHours(fromIso: string, toIso: string | Date, mode: HoursMode) {
  const from = new Date(fromIso).getTime();
  const to = typeof toIso === "string" ? new Date(toIso).getTime() : toIso.getTime();
  if (!(to > from)) return 0;
  if (mode === "24h") return (to - from) / 3_600_000;

  let ms = 0;
  const start = chileDate(from);
  // Recorre día a día (en hora de Chile) sumando la parte de cada ventana.
  for (let i = -1; i < 4000; i++) {
    const base = new Date(Date.UTC(start.y, start.m - 1, start.d + i));
    const y = base.getUTCFullYear(), m = base.getUTCMonth() + 1, d = base.getUTCDate();
    const dayStart = chileToUtc(y, m, d, 0);
    if (dayStart > to) break;
    for (const [h1, h2] of WINDOWS[mode]) {
      const a = chileToUtc(y, m, d, h1);
      const b = chileToUtc(y, m, d + (h2 === 24 ? 1 : 0), h2 === 24 ? 0 : h2);
      const s = Math.max(a, from), e = Math.min(b, to);
      if (e > s) ms += e - s;
    }
  }
  return ms / 3_600_000;
}

/** «3 h 20 min», «2 d 5 h». */
export function formatHours(h: number) {
  if (h < 1) return `${Math.max(0, Math.round(h * 60))} min`;
  if (h < 48) {
    const hh = Math.floor(h), mm = Math.round((h - hh) * 60);
    return mm ? `${hh} h ${mm} min` : `${hh} h`;
  }
  const d = Math.floor(h / 24), hh = Math.round(h - d * 24);
  return hh ? `${d} d ${hh} h` : `${d} d`;
}
