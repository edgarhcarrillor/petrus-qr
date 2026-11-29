/**
 * Catálogo de precios de Petrus QR (CLP netos, + IVA). Funciones puras.
 * Si cambian los precios, se cambian aquí: las cotizaciones y cuentas ya
 * creadas guardan su propio monto y no se ven afectadas.
 */
import { addMonths, todayCL } from "@/lib/billing";

/** Precio base mensual por tamaño de paquete (planos activos). */
export const TIERS = [
  { maxQr: 5, monthly: 15_000 },
  { maxQr: 10, monthly: 27_000 },
  { maxQr: 20, monthly: 45_000 },
  { maxQr: 50, monthly: 95_000 },
  { maxQr: 100, monthly: 165_000 },
] as const;

/** Paquete que se muestra seleccionado por defecto (oferta principal). */
export const FEATURED_TIER = 20;

export type FeatureKey = "logo" | "search" | "feedback";

/** Funciones adicionales: % sobre el precio base del paquete. */
export const FEATURES: { key: FeatureKey; pct: number; name: string; detail: string }[] = [
  { key: "logo", pct: 10, name: "Logo de tu empresa en el QR", detail: "Tu logo al centro de todos los QR que instalas." },
  {
    key: "search",
    pct: 20,
    name: "Buscador de marquillas",
    detail: "En planos eléctricos: el técnico busca una marquilla y el plano lo lleva a ella.",
  },
  {
    key: "feedback",
    pct: 20,
    name: "Retroalimentación de terreno",
    detail: "Los técnicos reportan problemas por marquilla y te llegan al panel con su estado.",
  },
];

/** Plazos de pago y su descuento. */
export const TERMS = [
  { months: 1, discountPct: 0, label: "Mensual", tag: "Sin descuento" },
  { months: 12, discountPct: 15, label: "1 año", tag: "−15%" },
  { months: 36, discountPct: 20, label: "3 años", tag: "−20%" },
  { months: 60, discountPct: 25, label: "5 años", tag: "−25%" },
] as const;

export type TermMonths = (typeof TERMS)[number]["months"];

export type Selection = {
  maxQr: number;
  features: Record<FeatureKey, boolean>;
  termMonths: number;
};

export function tierPrice(maxQr: number): number | null {
  return TIERS.find((t) => t.maxQr === maxQr)?.monthly ?? null;
}

export function termOf(months: number) {
  return TERMS.find((t) => t.months === months) ?? null;
}

export function featurePct(features: Record<FeatureKey, boolean>) {
  return FEATURES.reduce((n, f) => n + (features[f.key] ? f.pct : 0), 0);
}

/** Precio de lista mensual y total a pagar por adelantado según el plazo. null = tamaño fuera de catálogo. */
export function quote(sel: Selection) {
  const base = tierPrice(sel.maxQr);
  const term = termOf(sel.termMonths);
  if (base === null || !term) return null;
  const monthly = Math.round(base * (1 + featurePct(sel.features) / 100));
  const list = monthly * term.months;
  const total = Math.round(list * (1 - term.discountPct / 100));
  return { base, monthly, list, total, saving: list - total, term };
}

/**
 * Meses que quedan del periodo pagado, contando el mes en curso completo
 * (contratar el 15 de mayo con el periodo pagado hasta el 1 de enero = 8 meses).
 */
export function remainingMonths(paidUntil: string, today = todayCL()) {
  if (paidUntil <= today) return 0;
  let n = 1;
  while (addMonths(today, n) < paidUntil) n++;
  return n;
}

/**
 * Prorrateo de una ampliación a mitad de periodo: la diferencia mensual de
 * lista × meses que quedan, con el mismo descuento del contrato.
 */
export function prorate(monthlyDelta: number, months: number, discountPct: number) {
  return Math.round(monthlyDelta * months * (1 - discountPct / 100));
}

const clpFmt = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
export function clp(n: number) {
  return clpFmt.format(n);
}

/** Texto corto de un paquete: "Hasta 20 planos + logo + buscador · 1 año". */
export function describe(sel: Selection) {
  const parts = [`Hasta ${sel.maxQr} planos`];
  if (sel.features.logo) parts.push("logo");
  if (sel.features.search) parts.push("buscador de marquillas");
  if (sel.features.feedback) parts.push("retroalimentación de terreno");
  return `${parts.join(" + ")} · ${termOf(sel.termMonths)?.label ?? `${sel.termMonths} meses`}`;
}
