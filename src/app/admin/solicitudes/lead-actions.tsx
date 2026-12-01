"use client";

import { useState, useTransition } from "react";
import { setLeadStatus } from "./actions";

/** Botones para un contacto de la página promocional. */
export function LeadActions({ id, status }: { id: string; status: "nuevo" | "contactado" | "descartado" }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function set(next: string) {
    setError(null);
    start(async () => {
      const r = await setLeadStatus(id, next);
      if (!r.ok) setError(r.error);
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {status === "nuevo" ? (
        <>
          <button type="button" className="btn btn-primary px-3 py-1.5" disabled={pending} onClick={() => set("contactado")}>
            Marcar contactado
          </button>
          <button type="button" className="btn px-3 py-1.5" disabled={pending} onClick={() => set("descartado")}>
            Descartar
          </button>
        </>
      ) : (
        <button type="button" className="btn px-3 py-1.5" disabled={pending} onClick={() => set("nuevo")}>
          Volver a pendiente
        </button>
      )}
      {error && <span className="text-sm text-danger">{error}</span>}
    </div>
  );
}
