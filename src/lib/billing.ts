/**
 * Paquetes y vencimientos. Funciones puras (sirven en servidor y navegador).
 * Los días límite deben coincidir con public.account_can_edit (migración 0004).
 */

/** Correo de ventas y cobranza (por ahora SAMI Global, del mismo holding). */
export const CONTACT_EMAIL = "contacto@sammyglobal.cl";

/** Hasta este día de atraso todo funciona igual (periodo de gracia). */
export const GRACE_DAYS = 15;
/** Hasta este día de atraso el panel queda en solo lectura; después, espera en el visor. */
export const HOLD_AFTER_DAYS = 30;
/** Espera del visor con la cuenta morosa. */
export const HOLD_SECONDS = 150;

/** Tamaños de paquete que se ofrecen (máx. de planos / QR). */
export const PACKAGE_SIZES = [1, 2, 5, 10] as const;

export type Phase = "al_dia" | "gracia" | "solo_lectura" | "espera";

export type Billing = {
  is_superadmin: boolean;
  paid_until: string | null; // YYYY-MM-DD
};

export const PHASE_LABEL: Record<Phase, string> = {
  al_dia: "Al día",
  gracia: "En gracia",
  solo_lectura: "Solo lectura",
  espera: "Visor con espera",
};

/** Fecha de hoy en Chile, YYYY-MM-DD. */
export function todayCL(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(now);
}

function toUtc(d: string) {
  const [y, m, day] = d.split("-").map(Number);
  return Date.UTC(y, m - 1, day);
}

function fromUtc(ms: number) {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Días entre dos fechas YYYY-MM-DD (b − a). */
export function daysBetween(a: string, b: string) {
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
}

export function addDays(d: string, n: number) {
  return fromUtc(toUtc(d) + n * 86_400_000);
}

/** Suma meses; si el día no existe en el mes de destino, usa el último (31 ene + 1 = 28/29 feb). */
export function addMonths(d: string, n: number) {
  const [y, m, day] = d.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, last));
  return fromUtc(target.getTime());
}

/** Días de atraso (negativo = días que faltan para vencer). null = sin vencimiento. */
export function daysOverdue(b: Billing, today = todayCL()): number | null {
  if (b.is_superadmin || !b.paid_until) return null;
  return daysBetween(b.paid_until, today);
}

export function phaseOf(b: Billing, today = todayCL()): Phase {
  const late = daysOverdue(b, today);
  if (late === null || late <= 0) return "al_dia";
  if (late <= GRACE_DAYS) return "gracia";
  if (late <= HOLD_AFTER_DAYS) return "solo_lectura";
  return "espera";
}

export function canEdit(b: Billing, today = todayCL()) {
  const p = phaseOf(b, today);
  return p === "al_dia" || p === "gracia";
}

/**
 * Meses caídos que se cobran al reactivar: cada mes (o fracción) desde
 * paid_until hasta hoy. 0 si está al día.
 */
export function monthsOwed(b: Billing, today = todayCL()): number {
  const late = daysOverdue(b, today);
  if (late === null || late <= 0 || !b.paid_until) return 0;
  let n = 0;
  while (addMonths(b.paid_until, n) < today) n++;
  return n;
}

/**
 * Renovación: el periodo nuevo parte donde terminó el anterior, NO el día del
 * pago. Así los meses caídos quedan cobrados dentro del año que se paga.
 * Sin fecha previa, parte hoy.
 */
export function renewal(paidUntil: string | null, months: number, today = todayCL()) {
  const from = paidUntil ?? today;
  return { from, to: addMonths(from, months) };
}

export function packageLabel(maxQr: number) {
  if (maxQr >= 10000) return "Planos ilimitados";
  return maxQr === 1 ? "1 plano" : `Hasta ${maxQr} planos`;
}

const fmtDate = new Intl.DateTimeFormat("es-CL", { dateStyle: "medium", timeZone: "UTC" });

/** 2026-11-29 → "29 nov 2026". */
export function fechaCorta(d: string) {
  return fmtDate.format(new Date(toUtc(d)));
}
