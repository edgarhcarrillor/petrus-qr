"use client";

import { useActionState, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CircleCheck } from "lucide-react";
import { CONTACT_EMAIL } from "@/lib/billing";
import { RutInput } from "@/components/rut-input";
import { submitKeepingValues } from "@/lib/forms";
import { clp, features as featureList, quote, terms, type FeatureKey, type Pricing } from "@/lib/pricing";
import { submitQuote } from "./actions";

const choice = (on: boolean) =>
  `flex-1 basis-28 rounded-2xl border-2 p-3.5 text-left transition ${
    on ? "border-brand bg-brand/5" : "border-line bg-surface hover:border-brand/40"
  }`;

export function QuoteBuilder({ pricing }: { pricing: Pricing }) {
  const FEATURES = featureList(pricing);
  const TERMS = terms(pricing);
  const TIERS = pricing.tiers;
  const ref = useSearchParams().get("ref") ?? "";
  const [maxQr, setMaxQr] = useState<number>(pricing.featuredTier);
  const [term, setTerm] = useState<number>(12);
  const [features, setFeatures] = useState<Record<FeatureKey, boolean>>({ logo: true, search: true, feedback: true, jobs: false });
  const [billingType, setBillingType] = useState<"empresa" | "persona">("empresa");
  const [result, action, pending] = useActionState(submitQuote, null);

  const q = quote(pricing, { maxQr, features, termMonths: term })!;

  if (result?.ok) {
    return (
      <div className="card mx-auto flex max-w-xl flex-col items-start gap-3 p-8">
        <CircleCheck size={40} className="text-ok" aria-hidden />
        <h2 className="text-2xl font-semibold">¡Solicitud enviada!</h2>
        <p>
          Pediste <strong>{result.summary}</strong> por <strong>{result.total} + IVA</strong>.
        </p>
        <p className="text-muted">
          Te enviamos una copia a tu correo. Te contactaremos para confirmar los detalles y los datos de pago; cuando
          confirmemos el pago recibirás tu acceso.
        </p>
        <p className="text-sm text-muted">¿Dudas? Escribe a {CONTACT_EMAIL}.</p>
      </div>
    );
  }

  return (
    <form onSubmit={submitKeepingValues(action)} className="flex flex-wrap items-start gap-6">
      <input type="hidden" name="max_qr" value={maxQr} />
      <input type="hidden" name="term" value={term} />
      <input type="hidden" name="ref" value={ref} />

      <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-8">
        <section className="flex flex-col gap-3">
          <h2 className="font-semibold">1. Planos activos</h2>
          <div className="flex flex-wrap gap-2.5">
            {TIERS.map((t) => (
              <button
                key={t.maxQr}
                type="button"
                aria-pressed={maxQr === t.maxQr}
                onClick={() => setMaxQr(t.maxQr)}
                className={choice(maxQr === t.maxQr)}
              >
                <span className="block text-xs text-muted">{t.maxQr === 1 ? "Solo" : "Hasta"}</span>
                <span className="block text-2xl font-bold leading-tight">{t.maxQr}</span>
                <span className="mt-2 block text-sm font-semibold">
                  {clp(t.monthly)}
                  <span className="font-normal text-muted"> /mes</span>
                </span>
              </button>
            ))}
            <a
              href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`Petrus QR: más de ${TIERS[TIERS.length - 1].maxQr} planos`)}`}
              className="flex flex-1 basis-28 flex-col justify-center rounded-2xl border-2 border-dashed border-line p-3.5"
            >
              <span className="block text-xs text-muted">Más de</span>
              <span className="block text-2xl font-bold leading-tight">{TIERS[TIERS.length - 1].maxQr}</span>
              <span className="mt-2 block text-sm font-semibold text-brand">A medida</span>
            </a>
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="font-semibold">2. Funciones adicionales</h2>
          <div className="card divide-y divide-line overflow-hidden">
            {FEATURES.map((f) => (
              <label key={f.key} className="flex cursor-pointer flex-wrap items-center gap-4 px-5 py-4">
                <input
                  type="checkbox"
                  name={`f_${f.key}`}
                  checked={features[f.key]}
                  onChange={(e) => setFeatures({ ...features, [f.key]: e.target.checked })}
                  className="size-5 accent-brand"
                />
                <span className="min-w-0 flex-[1_1_240px]">
                  <span className="block font-medium">{f.name}</span>
                  <span className="block text-sm text-muted">{f.detail}</span>
                </span>
                <span className="text-right">
                  <span className="block font-semibold">+{f.pct}%</span>
                  <span className="block text-sm text-muted">{clp((q.base * f.pct) / 100)} /mes</span>
                </span>
              </label>
            ))}
            <label className="flex cursor-pointer flex-wrap items-center gap-4 bg-bg/60 px-5 py-4">
              <input type="checkbox" name="adjust_service" className="size-5 accent-brand" />
              <span className="min-w-0 flex-[1_1_240px]">
                <span className="block font-medium">Ajuste de planos por Petrus</span>
                <span className="block text-sm text-muted">
                  Preparamos tus planos para el buscador de marquillas. Pago único por plano.
                </span>
              </span>
              <span className="text-sm text-muted">Se cotiza aparte</span>
            </label>
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="font-semibold">3. Plazo y forma de pago</h2>
          <div className="flex flex-wrap gap-2.5">
            {TERMS.map((t) => (
              <button
                key={t.months}
                type="button"
                aria-pressed={term === t.months}
                onClick={() => setTerm(t.months)}
                className={choice(term === t.months)}
              >
                <span className="block font-semibold">{t.label}</span>
                <span className={`mt-1 block text-sm ${t.discountPct ? "text-ok" : "text-muted"}`}>{t.tag}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="font-semibold">4. Tus datos</h2>
          <div className="card grid gap-4 p-5 sm:grid-cols-2">
            <label className="field">
              <span>Empresa</span>
              <input name="company" required maxLength={120} autoComplete="organization" />
            </label>
            <label className="field">
              <span>Tu nombre</span>
              <input name="contact_name" required maxLength={120} autoComplete="name" />
            </label>
            <label className="field">
              <span>Correo</span>
              <input name="email" type="email" required maxLength={200} autoComplete="email" />
            </label>
            <label className="field">
              <span>
                Teléfono <span className="font-normal text-muted">(opcional)</span>
              </span>
              <input name="phone" maxLength={40} autoComplete="tel" placeholder="+56 9 …" />
            </label>
            <fieldset className="flex flex-wrap gap-2 text-sm sm:col-span-2">
              <legend className="mb-1.5 font-medium">Documento</legend>
              {(["empresa", "persona"] as const).map((t) => (
                <label
                  key={t}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 ${
                    billingType === t ? "border-brand bg-brand/5 font-medium" : "border-line"
                  }`}
                >
                  <input
                    type="radio"
                    name="billing_type"
                    value={t}
                    checked={billingType === t}
                    onChange={() => setBillingType(t)}
                    className="accent-brand"
                  />
                  {t === "empresa" ? "Factura (empresa)" : "Boleta (persona)"}
                </label>
              ))}
            </fieldset>
            <label className="field">
              <span>
                RUT <span className="font-normal text-muted">(opcional)</span>
              </span>
              <RutInput name="billing_rut" />
            </label>
            <label className="field sm:col-span-2">
              <span>
                Comentarios <span className="font-normal text-muted">(opcional)</span>
              </span>
              <textarea name="message" rows={3} maxLength={2000} placeholder="Cuántos clientes atiendes, tipo de gabinetes, plazos…" />
            </label>
            {/* Trampa para bots: oculta para personas. */}
            <label className="hidden" aria-hidden="true">
              Sitio web
              <input name="website" tabIndex={-1} autoComplete="off" />
            </label>
          </div>
        </section>
      </div>

      <aside className="card sticky top-6 flex min-w-0 flex-[1_1_320px] flex-col gap-3.5 p-6">
        <h2 className="font-semibold">Tu paquete</h2>
        <div className="flex flex-col gap-2 text-sm">
          <div className="flex justify-between gap-3">
            <span>{maxQr === 1 ? "1 plano" : `Hasta ${maxQr} planos`}</span>
            <span>{clp(q.base)}</span>
          </div>
          {FEATURES.filter((f) => features[f.key]).map((f) => (
            <div key={f.key} className="flex justify-between gap-3 text-muted">
              <span>
                {f.name} (+{f.pct}%)
              </span>
              <span>{clp((q.base * f.pct) / 100)}</span>
            </div>
          ))}
          <div className="flex justify-between gap-3 border-t border-line pt-2">
            <span>Precio de lista</span>
            <span className="font-semibold">{clp(q.monthly)} /mes</span>
          </div>
        </div>
        <div className="flex flex-col gap-1.5 border-t border-line pt-3.5">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm">{term === 1 ? "Pagas cada mes" : `Pagas por ${q.term.label}`}</span>
            <span className="text-3xl font-bold">{clp(q.total)}</span>
          </div>
          <div className="flex justify-between gap-3 text-sm text-muted">
            <span>{term === 1 ? "Sin permanencia" : `${term} meses por adelantado`}</span>
            <span>+ IVA</span>
          </div>
          {q.saving > 0 && (
            <p className="mt-1 rounded-lg bg-green-50 px-3 py-2 text-sm font-medium text-ok">
              Ahorras {clp(q.saving)} · equivale a {clp(q.total / term)} al mes
            </p>
          )}
        </div>
        {result && !result.ok && <p className="text-sm text-danger">{result.error}</p>}
        <button className="btn btn-primary min-h-12 text-base" disabled={pending}>
          {pending ? "Enviando…" : "Solicitar este paquete"}
        </button>
        <p className="text-xs text-muted">
          Puedes agregar funciones o más planos después: pagas solo los meses que quedan de tu contrato, con el mismo
          descuento.
        </p>
      </aside>
    </form>
  );
}
