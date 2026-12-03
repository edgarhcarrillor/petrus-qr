/**
 * Catálogo de precios de Petrus QR (CLP netos, + IVA). Funciones puras.
 * Los valores (precio por paquete, % de cada función, descuento por plazo)
 * los edita el superadmin en /admin/precios y viven en la base
 * (app_settings 'pricing'; ver src/lib/pricing-store.ts). DEFAULT_PRICING
 * se usa si aún no hay nada guardado.
 * Las cotizaciones y cuentas ya creadas guardan su propio monto: cambiar los
 * precios no cambia lo que ya se ofreció.
 */
import { addMonths, todayCL } from "@/lib/billing";

export type FeatureKey = "logo" | "search" | "feedback" | "jobs";
export const TERM_MONTHS = [1, 12, 36, 60] as const;
export type TermMonths = (typeof TERM_MONTHS)[number];

export type Pricing = {
  /** Paquetes: máximo de planos y precio base mensual. Ordenados por tamaño. */
  tiers: { maxQr: number; monthly: number }[];
  /** Paquete que aparece seleccionado en /cotizar (oferta principal). */
  featuredTier: number;
  /** % sobre el precio base del paquete. */
  featurePct: Record<FeatureKey, number>;
  /** % de descuento por plazo pagado por adelantado. */
  termDiscount: Record<TermMonths, number>;
};

export const DEFAULT_PRICING: Pricing = {
  tiers: [
    { maxQr: 5, monthly: 15_000 },
    { maxQr: 10, monthly: 27_000 },
    { maxQr: 20, monthly: 45_000 },
    { maxQr: 50, monthly: 95_000 },
    { maxQr: 100, monthly: 165_000 },
  ],
  featuredTier: 20,
  featurePct: { logo: 10, search: 20, feedback: 20, jobs: 25 },
  termDiscount: { 1: 0, 12: 15, 36: 20, 60: 25 },
};

export const FEATURE_INFO: { key: FeatureKey; name: string; detail: string }[] = [
  { key: "logo", name: "Logo de tu empresa en el QR", detail: "Tu logo al centro de todos los QR que instalas." },
  {
    key: "search",
    name: "Buscador de marquillas",
    detail: "En planos eléctricos: el técnico busca una marquilla y el plano lo lleva a ella.",
  },
  {
    key: "feedback",
    name: "Retroalimentación de terreno",
    detail: "Los técnicos reportan problemas por marquilla y te llegan al panel con su estado.",
  },
  {
    key: "jobs",
    name: "Trabajos de mantenimiento",
    detail: "Asignas mantenciones por tablero; el técnico las cierra en el QR con fotos de antes y después.",
  },
];

export const TERM_LABEL: Record<number, string> = { 1: "Mensual", 12: "1 año", 36: "3 años", 60: "5 años" };

export type Selection = {
  maxQr: number;
  features: Record<FeatureKey, boolean>;
  termMonths: number;
};

/** Valida y completa un catálogo leído de la base (o del formulario). null = inválido. */
export function parsePricing(v: unknown): Pricing | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Partial<Pricing>;
  const int = (n: unknown, min: number, max: number) => (Number.isInteger(n) && (n as number) >= min && (n as number) <= max ? (n as number) : null);
  if (!Array.isArray(o.tiers) || !o.tiers.length || o.tiers.length > 12) return null;
  const tiers: Pricing["tiers"] = [];
  for (const t of o.tiers) {
    const maxQr = int(t?.maxQr, 1, 9999);
    const monthly = int(t?.monthly, 0, 100_000_000);
    if (maxQr === null || monthly === null || tiers.some((x) => x.maxQr === maxQr)) return null;
    tiers.push({ maxQr, monthly });
  }
  tiers.sort((a, b) => a.maxQr - b.maxQr);
  const featurePct = {} as Record<FeatureKey, number>;
  for (const f of FEATURE_INFO) {
    // Una función nueva aún no está en el catálogo guardado: usa su % por defecto.
    const raw = o.featurePct?.[f.key];
    const p = raw === undefined ? DEFAULT_PRICING.featurePct[f.key] : int(raw, 0, 500);
    if (p === null) return null;
    featurePct[f.key] = p;
  }
  const termDiscount = {} as Record<TermMonths, number>;
  for (const m of TERM_MONTHS) {
    const d = int((o.termDiscount as Record<number, unknown> | undefined)?.[m], 0, 90);
    if (d === null) return null;
    termDiscount[m] = d;
  }
  const featuredTier = tiers.some((t) => t.maxQr === o.featuredTier) ? (o.featuredTier as number) : tiers[Math.min(2, tiers.length - 1)].maxQr;
  return { tiers, featuredTier, featurePct, termDiscount };
}

export function tierPrice(p: Pricing, maxQr: number): number | null {
  return p.tiers.find((t) => t.maxQr === maxQr)?.monthly ?? null;
}

export function terms(p: Pricing) {
  return TERM_MONTHS.map((months) => {
    const discountPct = p.termDiscount[months];
    return { months, discountPct, label: TERM_LABEL[months], tag: discountPct ? `−${discountPct}%` : "Sin descuento" };
  });
}

export function termOf(p: Pricing, months: number) {
  return terms(p).find((t) => t.months === months) ?? null;
}

export function features(p: Pricing) {
  return FEATURE_INFO.map((f) => ({ ...f, pct: p.featurePct[f.key] }));
}

export function featurePct(p: Pricing, on: Record<FeatureKey, boolean>) {
  return FEATURE_INFO.reduce((n, f) => n + (on[f.key] ? p.featurePct[f.key] : 0), 0);
}

/** Precio de lista mensual y total a pagar por adelantado según el plazo. null = paquete fuera de catálogo. */
export function quote(p: Pricing, sel: Selection) {
  const base = tierPrice(p, sel.maxQr);
  const term = termOf(p, sel.termMonths);
  if (base === null || !term) return null;
  const monthly = Math.round(base * (1 + featurePct(p, sel.features) / 100));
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
  const parts = [sel.maxQr === 1 ? "1 plano" : `Hasta ${sel.maxQr} planos`];
  if (sel.features.logo) parts.push("logo");
  if (sel.features.search) parts.push("buscador de marquillas");
  if (sel.features.feedback) parts.push("retroalimentación de terreno");
  if (sel.features.jobs) parts.push("trabajos de mantenimiento");
  return `${parts.join(" + ")} · ${TERM_LABEL[sel.termMonths] ?? `${sel.termMonths} meses`}`;
}
