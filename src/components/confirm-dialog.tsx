"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, X } from "lucide-react";

/**
 * Confirmación antes de una acción con consecuencias (pausar, borrar,
 * transferir…). Explica qué va a pasar. Con `typeToConfirm`, hay que escribir
 * ese texto para habilitar el botón (para lo que no se puede deshacer).
 */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  danger = false,
  typeToConfirm,
  canConfirm = true,
  pending = false,
  error,
  onConfirm,
  onCancel,
}: {
  title: string;
  children: React.ReactNode;
  confirmLabel: string;
  danger?: boolean;
  typeToConfirm?: string;
  /** false = falta completar algo del contenido (ej. la nota). */
  canConfirm?: boolean;
  pending?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const [typed, setTyped] = useState("");
  const ready = canConfirm && (!typeToConfirm || typed.trim().toLowerCase() === typeToConfirm.trim().toLowerCase());

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !pending && onCancel();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel, pending]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" onClick={() => !pending && onCancel()}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-t-2xl bg-surface p-5 text-fg shadow-2xl sm:rounded-2xl"
      >
        <div className="flex items-start gap-3">
          <span className={`grid size-10 shrink-0 place-items-center rounded-full ${danger ? "bg-red-50 text-danger" : "bg-warn-bg text-warn-fg"}`}>
            <AlertTriangle size={20} />
          </span>
          <h2 id="confirm-title" className="flex-1 pt-2 font-semibold">
            {title}
          </h2>
          <button type="button" onClick={onCancel} disabled={pending} aria-label="Cerrar" className="rounded-full p-1 text-muted hover:bg-bg">
            <X size={18} />
          </button>
        </div>
        <div className="flex flex-col gap-3 text-sm text-muted">{children}</div>
        {typeToConfirm && (
          <label className="field">
            <span>
              Para confirmar, escribe <strong className="select-all">{typeToConfirm}</strong>
            </span>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoFocus />
          </label>
        )}
        {error && <p className="text-sm text-danger">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn" onClick={onCancel} disabled={pending}>
            Cancelar
          </button>
          <button
            type="button"
            className={`btn ${danger ? "border-danger bg-danger text-white hover:bg-danger hover:brightness-110" : "btn-primary"}`}
            disabled={!ready || pending}
            onClick={onConfirm}
          >
            {pending ? "Procesando…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
