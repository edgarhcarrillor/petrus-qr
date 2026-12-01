"use client";

import { useActionState, useState } from "react";
import { RutInput } from "@/components/rut-input";
import { submitKeepingValues } from "@/lib/forms";
import type { BillingInfo } from "@/lib/account";
import { updateMyAccount } from "../actions";

export function BillingForm({ account: a }: { account: BillingInfo }) {
  const [result, action, pending] = useActionState(updateMyAccount, null);
  const [type, setType] = useState(a.billing_type);
  const company = type === "empresa";

  return (
    <form onSubmit={submitKeepingValues(action)} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field">
          <span>Nombre de contacto</span>
          <input name="contact_name" defaultValue={a.contact_name ?? ""} maxLength={120} autoComplete="name" />
        </label>
        <label className="field">
          <span>Teléfono</span>
          <input name="contact_phone" defaultValue={a.contact_phone ?? ""} maxLength={40} autoComplete="tel" placeholder="+56 9 …" />
        </label>
      </div>

      <fieldset className="flex flex-wrap gap-2 text-sm">
        <legend className="mb-1.5 font-medium">Documento</legend>
        {(["empresa", "persona"] as const).map((t) => (
          <label
            key={t}
            className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 ${
              type === t ? "border-brand bg-brand/5 font-medium" : "border-line"
            }`}
          >
            <input
              type="radio"
              name="billing_type"
              value={t}
              checked={type === t}
              onChange={() => setType(t)}
              className="accent-brand"
            />
            {t === "empresa" ? "Factura (empresa)" : "Boleta (persona)"}
          </label>
        ))}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field">
          <span>{company ? "Razón social" : "Nombre completo"}</span>
          <input name="billing_name" defaultValue={a.billing_name ?? ""} maxLength={160} required={company} />
        </label>
        <label className="field">
          <span>
            RUT {!company && <span className="font-normal text-muted">(opcional)</span>}
          </span>
          <RutInput name="billing_rut" defaultValue={a.billing_rut ?? ""} required={company} />
        </label>
        {company && (
          <label className="field sm:col-span-2">
            <span>Giro</span>
            <input name="billing_giro" defaultValue={a.billing_giro ?? ""} maxLength={160} required />
          </label>
        )}
        <label className="field sm:col-span-2">
          <span>Dirección</span>
          <input name="billing_address" defaultValue={a.billing_address ?? ""} maxLength={200} required={company} autoComplete="street-address" />
        </label>
        <label className="field">
          <span>Comuna</span>
          <input name="billing_comuna" defaultValue={a.billing_comuna ?? ""} maxLength={80} required={company} />
        </label>
        <label className="field">
          <span>Ciudad</span>
          <input name="billing_city" defaultValue={a.billing_city ?? ""} maxLength={80} />
        </label>
        <label className="field sm:col-span-2">
          <span>
            Correo para enviar la {company ? "factura" : "boleta"}{" "}
            <span className="font-normal text-muted">(si es distinto al de acceso)</span>
          </span>
          <input name="billing_email" type="email" defaultValue={a.billing_email ?? ""} maxLength={200} />
        </label>
      </div>

      {result && !result.ok && <p className="text-sm text-danger">{result.error}</p>}
      {result?.ok && <p className="text-sm text-ok">Datos guardados ✓</p>}
      <button className="btn btn-primary self-start" disabled={pending}>
        {pending ? "Guardando…" : "Guardar datos"}
      </button>
    </form>
  );
}
