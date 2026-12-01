"use client";

import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { submitKeepingValues } from "@/lib/forms";
import { submitLead } from "./lead-actions";

/** «Quiero saber más»: deja los datos y Petrus contacta. */
export function LeadForm() {
  const ref = useSearchParams().get("ref") ?? "";
  const [result, action, pending] = useActionState(submitLead, null);

  if (result?.ok) {
    return (
      <div className="card flex flex-col items-center gap-3 p-8 text-center">
        <CheckCircle2 size={44} className="text-ok" />
        <p className="text-lg font-semibold">¡Gracias{result.name ? `, ${result.name}` : ""}!</p>
        <p className="text-muted">Te contactaremos pronto. Mientras tanto puedes armar tu paquete y ver el precio.</p>
        <a href={`/cotizar${ref ? `?ref=${encodeURIComponent(ref)}` : ""}`} className="btn btn-primary mt-2">
          Cotizar mi paquete
        </a>
      </div>
    );
  }

  return (
    <form onSubmit={submitKeepingValues(action)} className="card grid gap-4 p-6 sm:grid-cols-2">
      <input type="hidden" name="ref" value={ref} />
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
      <label className="field">
        Nombre
        <input name="name" required maxLength={120} autoComplete="name" />
      </label>
      <label className="field">
        Empresa
        <input name="company" maxLength={120} autoComplete="organization" />
      </label>
      <label className="field">
        Correo
        <input name="email" type="email" required maxLength={200} autoComplete="email" />
      </label>
      <label className="field">
        Teléfono
        <input name="phone" type="tel" maxLength={40} autoComplete="tel" />
      </label>
      <label className="field sm:col-span-2">
        Cargo o rubro (opcional)
        <input name="role" maxLength={80} placeholder="ej. jefe de mantención, integradora eléctrica" />
      </label>
      <label className="field sm:col-span-2">
        ¿Qué te gustaría resolver? (opcional)
        <textarea name="message" rows={3} maxLength={2000} placeholder="Cuántos tableros o gabinetes, qué tipo de planos…" />
      </label>
      {result && !result.ok && <p className="text-sm text-danger sm:col-span-2">{result.error}</p>}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button className="btn btn-primary" disabled={pending}>
          {pending ? "Enviando…" : "Quiero que me contacten"}
        </button>
        <span className="text-xs text-muted">Solo usamos tus datos para responderte.</span>
      </div>
    </form>
  );
}
