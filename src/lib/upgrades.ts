/**
 * Ampliaciones a mitad de periodo: agregar una función o pasar a un paquete
 * con más planos. Se cobra la diferencia de precio de lista × los meses que
 * quedan del periodo pagado, con el descuento del plazo contratado.
 * Funciones puras: la página las usa para mostrar el precio y el servidor
 * las vuelve a calcular al registrar la solicitud.
 */
import { todayCL } from "@/lib/billing";
import { features, prorate, quote, remainingMonths, tierPrice, type FeatureKey, type Pricing, type Selection } from "@/lib/pricing";

export type UpgradeAccount = {
  is_superadmin: boolean;
  status: "pendiente" | "activa";
  max_qr: number;
  feat_logo: boolean;
  feat_search: boolean;
  feat_feedback: boolean;
  feat_jobs: boolean;
  paid_until: string | null;
  discount_pct: number;
};

export type UpgradeTarget = { feature: FeatureKey } | { maxQr: number };

export type UpgradeOffer =
  | { ok: false; reason: string }
  | { ok: true; months: number; monthlyDelta: number; monthlyNew: number; amount: number; summary: string; next: Selection };

export function currentSelection(a: UpgradeAccount): Selection {
  return {
    maxQr: a.max_qr,
    features: { logo: a.feat_logo, search: a.feat_search, feedback: a.feat_feedback, jobs: a.feat_jobs },
    termMonths: 1, // solo se usa el precio de lista mensual
  };
}

/** ¿Se puede contratar por la página? (paquete de catálogo, activo, con periodo vigente) */
export function selfServiceReason(a: UpgradeAccount, p: Pricing, today = todayCL()): string | null {
  if (a.is_superadmin || a.status !== "activa") return "No disponible para esta cuenta";
  if (tierPrice(p, a.max_qr) === null) return "Tu paquete es a medida: escríbenos para cambiarlo";
  if (!a.paid_until) return "Tu cuenta no tiene periodo pagado: escríbenos";
  if (remainingMonths(a.paid_until, today) === 0) return "Tu periodo terminó: renueva primero";
  return null;
}

export function upgradeOffer(a: UpgradeAccount, p: Pricing, target: UpgradeTarget, today = todayCL()): UpgradeOffer {
  const blocked = selfServiceReason(a, p, today);
  if (blocked) return { ok: false, reason: blocked };

  const cur = currentSelection(a);
  const next: Selection = { ...cur, features: { ...cur.features } };
  let summary: string;
  if ("feature" in target) {
    const f = features(p).find((x) => x.key === target.feature);
    if (!f) return { ok: false, reason: "Función desconocida" };
    if (cur.features[f.key]) return { ok: false, reason: "Ya la tienes" };
    next.features[f.key] = true;
    summary = `Agregar ${f.name.toLowerCase()}`;
  } else {
    if (tierPrice(p, target.maxQr) === null || target.maxQr <= cur.maxQr) return { ok: false, reason: "Paquete inválido" };
    next.maxQr = target.maxQr;
    summary = `Ampliar a hasta ${target.maxQr} planos`;
  }

  const before = quote(p, cur)!.monthly;
  const after = quote(p, next)!.monthly;
  const months = remainingMonths(a.paid_until!, today);
  return {
    ok: true,
    months,
    monthlyDelta: after - before,
    monthlyNew: after,
    amount: prorate(after - before, months, a.discount_pct),
    summary,
    next,
  };
}
