"use client";

import { useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { REPORT_STATUS, REPORT_STATUS_LABEL, type ReportStatus } from "@/lib/reports";
import { addReportNote, setReportStatus } from "./actions";

const TONE: Record<ReportStatus, string> = {
  nuevo: "border-danger bg-red-50 text-danger",
  leido: "border-brand bg-brand/10 text-brand",
  en_reparacion: "border-amber-500 bg-warn-bg text-warn-fg",
  solucionado: "border-ok bg-green-50 text-ok",
  spam: "border-neutral-400 bg-neutral-100 text-neutral-600",
};

export type ReportEvent = {
  id: number;
  status: ReportStatus;
  note: string | null;
  done_by: string | null;
  actor_email: string | null;
  created_at: string;
  when: string;
};

/**
 * Estado, notas e historial de un aviso. «Solucionado» pide confirmar con qué
 * se hizo y quién lo hizo; todo queda registrado con fecha y usuario.
 */
export function ReportActions({
  id,
  status,
  readOnly,
  events,
  myName,
}: {
  id: string;
  status: ReportStatus;
  readOnly: boolean;
  events: ReportEvent[];
  myName: string | null;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [solve, setSolve] = useState(false);
  const [reopen, setReopen] = useState<ReportStatus | null>(null);
  const [note, setNote] = useState("");
  const [doneBy, setDoneBy] = useState(myName ?? "");
  const [extra, setExtra] = useState("");

  function change(next: ReportStatus) {
    if (next === status) return;
    if (next === "solucionado") return setSolve(true);
    if (status === "solucionado") return setReopen(next);
    run(() => setReportStatus(id, next));
  }

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) {
    setError(null);
    start(async () => {
      const r = await fn();
      if (r.ok) after?.();
      else setError(r.error ?? "No se pudo guardar");
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Estado del aviso">
        {REPORT_STATUS.map((s) => (
          <button
            key={s.key}
            type="button"
            disabled={readOnly || pending}
            onClick={() => change(s.key)}
            aria-pressed={status === s.key}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition disabled:cursor-not-allowed ${
              status === s.key ? TONE[s.key] : "border-line text-muted hover:bg-bg"
            }`}
          >
            {s.label}
          </button>
        ))}
        {!readOnly &&
          (status === "spam" ? (
            <button type="button" disabled={pending} onClick={() => run(() => setReportStatus(id, "leido"))} className="ml-auto rounded-full border border-line px-3 py-1 text-xs text-muted hover:bg-bg">
              No es spam
            </button>
          ) : (
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => setReportStatus(id, "spam"))}
              className="ml-auto rounded-full px-3 py-1 text-xs text-muted hover:bg-bg hover:text-danger"
              title="Aviso falso o de alguien ajeno: sale de la bandeja y de los contadores, sin borrarse"
            >
              Marcar como spam
            </button>
          ))}
      </div>

      {events.length > 0 && (
        <ol className="flex flex-col gap-1.5 border-l-2 border-line pl-3 text-sm">
          {events.map((e) => (
            <li key={e.id}>
              <span className="font-medium">{REPORT_STATUS_LABEL[e.status]}</span>
              <span className="text-muted"> · {e.when}{e.actor_email ? ` · ${e.actor_email}` : ""}</span>
              {e.done_by && <span className="block">Solucionado por: <strong>{e.done_by}</strong></span>}
              {e.note && <span className="block whitespace-pre-wrap text-muted">{e.note}</span>}
            </li>
          ))}
        </ol>
      )}

      {!readOnly && (
        <div className="flex gap-2">
          <input
            value={extra}
            onChange={(e) => setExtra(e.target.value)}
            maxLength={1000}
            placeholder="Agregar nota al historial (ej. OT 1234, se pidió repuesto)"
            className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm outline-none focus:border-brand"
          />
          {extra.trim() && (
            <button type="button" onClick={() => run(() => addReportNote(id, extra), () => setExtra(""))} disabled={pending} className="btn px-3 py-1.5">
              Agregar
            </button>
          )}
        </div>
      )}
      {error && !solve && !reopen && <p className="text-sm text-danger">{error}</p>}

      {solve && (
        <ConfirmDialog
          title="¿Marcar el aviso como solucionado?"
          confirmLabel="Sí, está solucionado"
          canConfirm={note.trim().length >= 3 && !!doneBy.trim()}
          pending={pending}
          error={error}
          onCancel={() => setSolve(false)}
          onConfirm={() => run(() => setReportStatus(id, "solucionado", note, doneBy), () => { setSolve(false); setNote(""); })}
        >
          <p>Confirma que el problema quedó resuelto en terreno. Esto queda registrado en el historial del aviso.</p>
          <label className="field text-fg">
            <span>¿Qué se hizo?</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} required placeholder="Ej. se reemplazó el interruptor Q1 y se probó la carga" />
          </label>
          <label className="field text-fg">
            <span>¿Quién lo solucionó?</span>
            <input value={doneBy} onChange={(e) => setDoneBy(e.target.value)} maxLength={120} required placeholder="Nombre del técnico o empresa" />
          </label>
        </ConfirmDialog>
      )}
      {reopen && (
        <ConfirmDialog
          title={`¿Reabrir el aviso como «${REPORT_STATUS_LABEL[reopen]}»?`}
          confirmLabel="Sí, reabrir"
          pending={pending}
          error={error}
          onCancel={() => setReopen(null)}
          onConfirm={() => run(() => setReportStatus(id, reopen, note), () => { setReopen(null); setNote(""); })}
        >
          <p>El aviso estaba solucionado. Cuenta por qué se reabre (opcional): queda en el historial.</p>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={1000} className="rounded-lg border border-line bg-surface px-3 py-2 text-base text-fg outline-none focus:border-brand" placeholder="Ej. volvió a fallar" />
        </ConfirmDialog>
      )}
    </div>
  );
}
