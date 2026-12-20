import { Check, Minus } from "lucide-react";
import { boardsLabel } from "@/lib/boards";
import type { AccountState } from "@/lib/account";
import { CONTACT_EMAIL, fechaCorta, packageLabel, PHASE_LABEL, todayCL } from "@/lib/billing";
import { clp, features, quote, remainingMonths, TERM_LABEL, type Pricing } from "@/lib/pricing";
import { currentSelection, selfServiceReason, upgradeOffer, type UpgradeTarget } from "@/lib/upgrades";
import { UpgradeButton } from "./upgrade-button";

const ON = { logo: "feat_logo", search: "feat_search", feedback: "feat_feedback", jobs: "feat_jobs" } as const;

/** Paquete del cliente: lo incluido, lo que puede contratar (prorrateado) y más planos. */
export function Membership({
  account: a,
  pricing,
  used,
  openRequest,
}: {
  account: AccountState;
  pricing: Pricing;
  used: number;
  openRequest: { summary: string; total_clp: number } | null;
}) {
  const today = todayCL();
  const unlimited = a.max_qr >= 10000;
  const term = TERM_LABEL[a.term_months] ? { label: TERM_LABEL[a.term_months] } : null;
  const blocked = selfServiceReason(a, pricing, today);
  const canBuy = !blocked && !openRequest;
  const months = a.paid_until ? remainingMonths(a.paid_until, today) : 0;
  const listMonthly = quote(pricing, currentSelection(a))?.monthly ?? null;

  const offerProps = (target: UpgradeTarget) => {
    const o = upgradeOffer(a, pricing, target, today);
    if (!o.ok) return null;
    return {
      target,
      title: o.summary,
      total: clp(o.amount),
      lines: [
        ["Diferencia de precio de lista", `${clp(o.monthlyDelta)} /mes`],
        ["Meses que quedan del periodo", `× ${o.months}`],
        ...(a.discount_pct ? ([[`Descuento de tu plazo (${term?.label ?? ""})`, `−${a.discount_pct}%`]] as [string, string][]) : []),
        ["Desde la renovación, precio de lista", `${clp(o.monthlyNew)} /mes`],
      ] as [string, string][],
    };
  };

  const biggerTiers = pricing.tiers.filter((t) => t.maxQr > a.max_qr).slice(0, 2);

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-col gap-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Tu paquete</p>
            <p className="mt-1 text-2xl font-semibold">{packageLabel(a.max_qr)}</p>
            <p className="text-sm font-medium">{boardsLabel(a.boards_per_qr)}</p>
            <p className="text-sm text-muted">
              {a.company}
              {term && !unlimited ? ` · plazo ${term.label.toLowerCase()}${a.discount_pct ? ` (−${a.discount_pct}%)` : ""}` : ""}
              {listMonthly !== null ? ` · lista ${clp(listMonthly)}/mes` : ""}
            </p>
          </div>
          <div className="text-right text-sm">
            <p>{a.paid_until ? `Pagado hasta el ${fechaCorta(a.paid_until)}` : "Sin vencimiento"}</p>
            {a.phase !== "al_dia" ? (
              <p className="text-danger">{PHASE_LABEL[a.phase]}</p>
            ) : (
              a.paid_until && months > 0 && <p className="text-muted">quedan {months} {months === 1 ? "mes" : "meses"}</p>
            )}
          </div>
        </div>
        {!unlimited && (
          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between text-sm">
              <span>Planos en uso</span>
              <span className="font-semibold">
                {used} de {a.max_qr}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-bg">
              <div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, (used / a.max_qr) * 100)}%` }} />
            </div>
          </div>
        )}
        {openRequest && (
          <p className="rounded-lg bg-warn-bg px-3 py-2 text-sm text-warn-fg">
            Solicitud pendiente de pago: {openRequest.summary} · {clp(openRequest.total_clp)} + IVA. Se activa apenas
            confirmemos el pago.
          </p>
        )}
      </div>

      <div className="border-t border-line">
        <h3 className="px-5 pt-4 text-sm font-semibold">Funciones</h3>
        <ul className="divide-y divide-line">
          {features(pricing).map((f) => {
            const has = a[ON[f.key]];
            const offer = !has && canBuy ? offerProps({ feature: f.key }) : null;
            return (
              <li key={f.key} className={`flex flex-wrap items-center gap-3 px-5 py-3.5 ${has ? "" : "bg-bg/50"}`}>
                <span
                  className={`grid size-7 shrink-0 place-items-center rounded-full ${has ? "bg-green-50 text-ok" : "bg-bg text-muted"}`}
                  aria-hidden
                >
                  {has ? <Check size={15} /> : <Minus size={15} />}
                </span>
                <span className="min-w-0 flex-[1_1_240px]">
                  <span className={`block font-medium ${has ? "" : "text-muted"}`}>{f.name}</span>
                  <span className="block text-sm text-muted">{f.detail}</span>
                </span>
                {has ? (
                  <span className="rounded-full bg-green-50 px-3 py-1 text-sm font-semibold text-ok">Incluido</span>
                ) : offer ? (
                  <>
                    <span className="text-sm text-muted">
                      +{f.pct}% · {offer.total} por {months} {months === 1 ? "mes" : "meses"}
                    </span>
                    <UpgradeButton {...offer} />
                  </>
                ) : (
                  <span className="text-sm text-muted">No incluido</span>
                )}
              </li>
            );
          })}
          <li className="flex flex-wrap items-center gap-3 bg-bg/50 px-5 py-3.5">
            <span className={`grid size-7 shrink-0 place-items-center rounded-full ${a.adjust_service ? "bg-green-50 text-ok" : "bg-bg text-muted"}`} aria-hidden>
              {a.adjust_service ? <Check size={15} /> : <Minus size={15} />}
            </span>
            <span className="min-w-0 flex-[1_1_240px]">
              <span className="block font-medium">Ajuste de planos por Petrus</span>
              <span className="block text-sm text-muted">Preparamos tus planos para el buscador. Servicio aparte.</span>
            </span>
            {a.adjust_service ? (
              <span className="rounded-full bg-green-50 px-3 py-1 text-sm font-semibold text-ok">Incluido</span>
            ) : (
              <a href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Cotizar ajuste de planos")}`} className="btn">
                Cotizar
              </a>
            )}
          </li>
        </ul>
      </div>

      {canBuy && biggerTiers.length > 0 && (
        <div className="border-t border-line px-5 py-4">
          <h3 className="mb-2 text-sm font-semibold">¿Necesitas más planos?</h3>
          <div className="flex flex-col gap-2">
            {biggerTiers.map((t) => {
              const offer = offerProps({ maxQr: t.maxQr });
              if (!offer) return null;
              return (
                <div key={t.maxQr} className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-sm">
                    Hasta {t.maxQr} planos · {offer.total} por {months} {months === 1 ? "mes" : "meses"}
                  </span>
                  <UpgradeButton {...offer} label="Ampliar" />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {blocked && !unlimited && (
        <p className="border-t border-line px-5 py-3 text-xs text-muted">
          {blocked}. Escríbenos a{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="underline">
            {CONTACT_EMAIL}
          </a>
          .
        </p>
      )}
    </section>
  );
}
