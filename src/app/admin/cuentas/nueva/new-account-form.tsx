"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { submitKeepingValues } from "@/lib/forms";
import { qrBaseUrl } from "@/lib/constants";
import { clp } from "@/lib/pricing";
import type { QuoteRequest } from "@/lib/requests";
import { createAccount } from "../actions";
import { Credentials } from "../credentials";
import { PackageFields } from "../package-fields";

export function NewAccountForm({ today, request: r }: { today: string; request: QuoteRequest | null }) {
  const [result, action, pending] = useActionState(createAccount, null);
  const [activate, setActivate] = useState<"later" | "now">("later");
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- origin solo existe en el navegador
    setOrigin(qrBaseUrl(window.location.origin));
  }, []);

  if (result?.ok) {
    return (
      <div className="card flex flex-col gap-4 p-6">
        {result.password ? (
          <>
            <p className="font-medium">Cuenta creada y activa ✓</p>
            {result.emailed && <p className="text-sm text-muted">Le enviamos el acceso por correo a {result.email}.</p>}
            <Credentials email={result.email} password={result.password} loginUrl={`${origin}/login`} />
          </>
        ) : (
          <>
            <p className="font-medium">Cuenta creada · pendiente de pago ✓</p>
            <p className="text-sm text-muted">
              {result.email} todavía no puede entrar. Cuando verifiques el pago, entra a la cuenta y toca{" "}
              <strong>«Pago confirmado: activar»</strong>: ahí se genera su acceso y se lo enviamos.
            </p>
          </>
        )}
        <div className="flex gap-2">
          <Link href={`/admin/cuentas/${result.ownerId}`} className="btn btn-primary">
            Ver la cuenta
          </Link>
          <Link href="/admin/cuentas" className="btn">
            Volver a cuentas
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submitKeepingValues(action)} className="card flex flex-col gap-4 p-6">
      {r && (
        <div className="rounded-lg bg-brand/5 p-3 text-sm">
          Datos de la cotización de <strong>{r.contact_name}</strong>: {r.summary} · {clp(r.total_clp)} + IVA.
          <input type="hidden" name="solicitud" value={r.id} />
        </div>
      )}
      <label className="field">
        <span>Empresa</span>
        <input name="company" required maxLength={120} defaultValue={r?.company ?? ""} placeholder="Integradora Ejemplo SpA" />
      </label>
      <label className="field">
        <span>Correo del cliente (será su usuario)</span>
        <input name="email" type="email" required maxLength={200} autoComplete="off" defaultValue={r?.email ?? ""} />
      </label>

      <PackageFields
        maxQr={r?.max_qr ?? 20}
        featLogo={r?.feat_logo ?? true}
        featSearch={r?.feat_search ?? true}
        featFeedback={r?.feat_feedback ?? false}
        featJobs={r?.feat_jobs ?? false}
        adjustService={r?.adjust_service ?? false}
        termMonths={r?.term_months ?? 12}
      />

      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="mb-1 font-medium">Pago</legend>
        <label className="flex items-start gap-3">
          <input type="radio" name="activate" value="later" checked={activate === "later"} onChange={() => setActivate("later")} className="mt-0.5 accent-brand" />
          <span>
            <span className="font-medium">Pendiente de pago</span>
            <span className="block text-muted">Se activa cuando confirmes el pago. Recomendado.</span>
          </span>
        </label>
        <label className="flex items-start gap-3">
          <input type="radio" name="activate" value="now" checked={activate === "now"} onChange={() => setActivate("now")} className="mt-0.5 accent-brand" />
          <span>
            <span className="font-medium">El pago ya está verificado: activar ahora</span>
            <span className="block text-muted">Se genera la clave temporal y el periodo parte en la fecha de inicio.</span>
          </span>
        </label>
      </fieldset>

      {activate === "now" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="field">
            <span>Inicio del periodo</span>
            <input name="start" type="date" defaultValue={today} required />
          </label>
          <label className="field">
            <span>
              Monto pagado <span className="font-normal text-muted">(CLP)</span>
            </span>
            <input name="amount" inputMode="numeric" defaultValue={r?.total_clp ?? ""} placeholder="opcional" />
          </label>
        </div>
      )}

      <label className="field">
        <span>
          Notas internas <span className="font-normal text-muted">(opcional)</span>
        </span>
        <textarea name="notes" rows={2} maxLength={2000} defaultValue={r?.message ?? ""} placeholder="Contacto, factura, condiciones…" />
      </label>

      {result && !result.ok && <p className="text-sm text-danger">{result.error}</p>}
      <button className="btn btn-primary" disabled={pending}>
        {pending ? "Creando…" : activate === "now" ? "Crear y activar cuenta" : "Crear cuenta pendiente de pago"}
      </button>
    </form>
  );
}
