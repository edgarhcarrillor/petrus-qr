"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { UpgradeTarget } from "@/lib/upgrades";
import { requestUpgrade } from "../actions";

/**
 * «Contratar»: abre el detalle del prorrateo y, al confirmar, registra la
 * solicitud (el servidor recalcula el monto).
 */
export function UpgradeButton({
  target,
  label = "Contratar",
  title,
  lines,
  total,
}: {
  target: UpgradeTarget;
  label?: string;
  title: string;
  lines: [string, string][];
  total: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (done) return <span className="text-sm font-medium text-ok">Solicitud enviada ✓</span>;
  if (!open) {
    return (
      <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  }
  return (
    <div className="w-full basis-full rounded-xl border border-line bg-bg p-4">
      <p className="mb-2 font-medium">{title}</p>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
        {lines.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">{k}</dt>
            <dd className="text-right">{v}</dd>
          </div>
        ))}
        <dt className="border-t border-line pt-2 font-semibold">Pagas ahora</dt>
        <dd className="border-t border-line pt-2 text-right text-lg font-bold">{total} + IVA</dd>
      </dl>
      <p className="mt-3 text-xs text-muted">
        Te enviaremos los datos de pago. Se activa apenas lo confirmemos.
      </p>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <button type="button" className="btn" onClick={() => setOpen(false)} disabled={pending}>
          Cancelar
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await requestUpgrade(target);
              if (!r.ok) setError(r.error);
              else {
                setDone(true);
                router.refresh();
              }
            })
          }
        >
          {pending ? "Enviando…" : "Solicitar contratación"}
        </button>
      </div>
    </div>
  );
}
