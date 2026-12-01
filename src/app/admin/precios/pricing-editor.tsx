"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { clp, FEATURE_INFO, TERM_LABEL, TERM_MONTHS, type FeatureKey, type Pricing, type TermMonths } from "@/lib/pricing";
import { resetPricing, savePricing, type SaveResult } from "./actions";

/** Número entero desde un input (vacío = 0; acepta "15.000"). */
const num = (v: string) => {
  const n = Number(v.replace(/[.\s$]/g, ""));
  return Number.isFinite(n) ? Math.round(n) : 0;
};

export function PricingEditor({ initial }: { initial: Pricing }) {
  const router = useRouter();
  const [p, setP] = useState<Pricing>(initial);
  const [target, setTarget] = useState(50_000);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<SaveResult | null>(null);
  const dirty = JSON.stringify(p) !== JSON.stringify(initial);

  const allPct = FEATURE_INFO.reduce((n, f) => n + p.featurePct[f.key], 0);
  const yearFactor = 12 * (1 - p.termDiscount[12] / 100);
  const sorted = [...p.tiers].sort((a, b) => a.maxQr - b.maxQr);

  const setTier = (i: number, patch: Partial<Pricing["tiers"][number]>) =>
    setP({ ...p, tiers: p.tiers.map((t, j) => (j === i ? { ...t, ...patch } : t)) });

  const run = (fn: () => Promise<SaveResult>) =>
    start(async () => {
      const r = await fn();
      setMsg(r);
      if (r.ok) router.refresh();
    });

  return (
    <div className="flex flex-col gap-6">
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-5">
          <div>
            <h2 className="font-semibold">Paquetes</h2>
            <p className="text-sm text-muted">Precio base mensual según la cantidad máxima de planos (QR).</p>
          </div>
          <button
            type="button"
            className="btn"
            disabled={p.tiers.length >= 12}
            onClick={() => setP({ ...p, tiers: [...p.tiers, { maxQr: (sorted.at(-1)?.maxQr ?? 0) * 2 || 1, monthly: 0 }] })}
          >
            <Plus size={15} /> Agregar paquete
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="text-left text-muted">
              <tr>
                <th className="px-5 py-2 font-medium">Hasta (planos)</th>
                <th className="px-5 py-2 font-medium">Precio base / mes</th>
                <th className="px-5 py-2 font-medium">Destacado</th>
                <th className="px-5 py-2" aria-label="Quitar" />
              </tr>
            </thead>
            <tbody>
              {p.tiers.map((t, i) => (
                <tr key={i} className="border-t border-line">
                  <td className="px-5 py-2">
                    <input
                      aria-label="Máximo de planos"
                      inputMode="numeric"
                      value={t.maxQr || ""}
                      onChange={(e) => setTier(i, { maxQr: num(e.target.value) })}
                      className="w-24 rounded-lg border border-line px-2 py-1.5"
                    />
                  </td>
                  <td className="px-5 py-2">
                    <span className="inline-flex items-center gap-1">
                      $
                      <input
                        aria-label="Precio base mensual"
                        inputMode="numeric"
                        value={t.monthly ? t.monthly.toLocaleString("es-CL") : ""}
                        onChange={(e) => setTier(i, { monthly: num(e.target.value) })}
                        className="w-32 rounded-lg border border-line px-2 py-1.5"
                      />
                    </span>
                  </td>
                  <td className="px-5 py-2">
                    <input
                      type="radio"
                      name="featured"
                      aria-label="Paquete destacado en la cotización"
                      checked={p.featuredTier === t.maxQr}
                      onChange={() => setP({ ...p, featuredTier: t.maxQr })}
                      className="size-4 accent-brand"
                    />
                  </td>
                  <td className="px-5 py-2 text-right">
                    <button
                      type="button"
                      className="btn border-transparent px-2 text-muted"
                      aria-label={`Quitar paquete de ${t.maxQr} planos`}
                      disabled={p.tiers.length <= 1}
                      onClick={() => setP({ ...p, tiers: p.tiers.filter((_, j) => j !== i) })}
                    >
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="border-t border-line px-5 py-3 text-xs text-muted">
          Más del paquete más grande se ofrece como «a medida» (contacto). Quitar un paquete no cambia a los clientes que ya
          lo tienen, pero ellos no podrán contratar ampliaciones por la página hasta que lo vuelvas a agregar.
        </p>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-1 font-semibold">Funciones adicionales</h2>
          <p className="mb-4 text-sm text-muted">Porcentaje sobre el precio base del paquete.</p>
          <div className="flex flex-col gap-3">
            {FEATURE_INFO.map((f) => (
              <label key={f.key} className="flex items-center justify-between gap-3 text-sm">
                <span>{f.name}</span>
                <span className="inline-flex items-center gap-1">
                  +
                  <input
                    inputMode="numeric"
                    value={p.featurePct[f.key]}
                    onChange={(e) =>
                      setP({ ...p, featurePct: { ...p.featurePct, [f.key as FeatureKey]: num(e.target.value) } })
                    }
                    className="w-16 rounded-lg border border-line px-2 py-1.5 text-right"
                  />
                  %
                </span>
              </label>
            ))}
          </div>
        </section>
        <section className="card p-5">
          <h2 className="mb-1 font-semibold">Descuento por plazo</h2>
          <p className="mb-4 text-sm text-muted">Sobre el precio de lista, pagando por adelantado.</p>
          <div className="flex flex-col gap-3">
            {TERM_MONTHS.map((m) => (
              <label key={m} className="flex items-center justify-between gap-3 text-sm">
                <span>{TERM_LABEL[m]}</span>
                <span className="inline-flex items-center gap-1">
                  −
                  <input
                    inputMode="numeric"
                    value={p.termDiscount[m]}
                    onChange={(e) =>
                      setP({ ...p, termDiscount: { ...p.termDiscount, [m as TermMonths]: num(e.target.value) } })
                    }
                    className="w-16 rounded-lg border border-line px-2 py-1.5 text-right"
                  />
                  %
                </span>
              </label>
            ))}
          </div>
        </section>
      </div>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line p-5">
          <div>
            <h2 className="font-semibold">Vista previa: cuánto paga el cliente</h2>
            <p className="text-sm text-muted">
              Pagando 1 año (−{p.termDiscount[12]}%). «Por plano» supone que usa todos los planos del paquete.
            </p>
          </div>
          <label className="flex items-center gap-2 text-sm">
            Meta por plano al año
            <span className="inline-flex items-center gap-1">
              $
              <input
                inputMode="numeric"
                value={target.toLocaleString("es-CL")}
                onChange={(e) => setTarget(num(e.target.value))}
                className="w-28 rounded-lg border border-line px-2 py-1.5"
              />
            </span>
          </label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-muted">
              <tr>
                <th className="px-5 py-2 font-medium">Paquete</th>
                <th className="px-5 py-2 text-right font-medium">Base / mes</th>
                <th className="px-5 py-2 text-right font-medium">Con todo / mes</th>
                <th className="px-5 py-2 text-right font-medium">1 año base</th>
                <th className="px-5 py-2 text-right font-medium">1 año con todo</th>
                <th className="px-5 py-2 text-right font-medium">Por plano / año, base</th>
                <th className="px-5 py-2 text-right font-medium">Por plano / año, con todo</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((t) => {
                const full = t.monthly * (1 + allPct / 100);
                const perBase = (t.monthly * yearFactor) / t.maxQr;
                const perFull = (full * yearFactor) / t.maxQr;
                const tone = (v: number) => (!target ? "" : v > target * 1.15 ? "text-danger" : v < target * 0.85 ? "text-warn-fg" : "text-ok");
                return (
                  <tr key={t.maxQr} className="border-t border-line">
                    <td className="px-5 py-2">{t.maxQr === 1 ? "1 plano" : `Hasta ${t.maxQr}`}</td>
                    <td className="px-5 py-2 text-right tabular-nums">{clp(t.monthly)}</td>
                    <td className="px-5 py-2 text-right tabular-nums">{clp(full)}</td>
                    <td className="px-5 py-2 text-right tabular-nums">{clp(t.monthly * yearFactor)}</td>
                    <td className="px-5 py-2 text-right tabular-nums">{clp(full * yearFactor)}</td>
                    <td className={`px-5 py-2 text-right font-medium tabular-nums ${tone(perBase)}`}>{clp(perBase)}</td>
                    <td className={`px-5 py-2 text-right font-medium tabular-nums ${tone(perFull)}`}>{clp(perFull)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {target > 0 && (
          <p className="border-t border-line px-5 py-3 text-xs text-muted">
            Colores frente a tu meta de {clp(target)}: <span className="font-medium text-ok">cerca (±15%)</span> ·{" "}
            <span className="font-medium text-danger">más caro</span> ·{" "}
            <span className="font-medium text-warn-fg">más barato</span>.
          </p>
        )}
      </section>

      <div className="sticky bottom-4 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface p-4 shadow-lg">
        <button className="btn btn-primary" disabled={pending || !dirty} onClick={() => run(() => savePricing(p))}>
          {pending ? "Guardando…" : "Guardar precios"}
        </button>
        <button className="btn" disabled={pending || !dirty} onClick={() => setP(initial)}>
          Descartar cambios
        </button>
        <button
          className="btn border-transparent text-muted"
          disabled={pending}
          onClick={() => {
            if (confirm("¿Volver a los precios por defecto?")) run(resetPricing);
          }}
        >
          <RotateCcw size={15} /> Precios por defecto
        </button>
        {msg && !msg.ok && <p className="text-sm text-danger">{msg.error}</p>}
        {msg?.ok && !dirty && <p className="text-sm text-ok">Guardado ✓ Ya se ve en la cotización.</p>}
        {dirty && <p className="text-sm text-warn-fg">Tienes cambios sin guardar.</p>}
      </div>
    </div>
  );
}
