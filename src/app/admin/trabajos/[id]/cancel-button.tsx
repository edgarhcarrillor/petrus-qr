"use client";

import { useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { cancelJob } from "../actions";

export function CancelJobButton({ id }: { id: string }) {
  const [ask, setAsk] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button type="button" className="btn btn-danger self-start" onClick={() => setAsk(true)}>
        Cancelar trabajo
      </button>
      {ask && (
        <ConfirmDialog
          title="¿Cancelar este trabajo?"
          confirmLabel="Sí, cancelar"
          danger
          pending={pending}
          error={error}
          onCancel={() => setAsk(false)}
          onConfirm={() =>
            start(async () => {
              const r = await cancelJob(id);
              if (r.ok) setAsk(false);
              else setError(r.error);
            })
          }
        >
          <p>Deja de aparecer como «Trabajo pendiente» en el QR del tablero. Queda en el historial como cancelado.</p>
        </ConfirmDialog>
      )}
    </>
  );
}
