"use client";

import { useState, useTransition } from "react";
import { REPORT_STATUS, type ReportStatus } from "@/lib/reports";
import { saveReportNote, setReportStatus } from "./actions";

const TONE: Record<ReportStatus, string> = {
  nuevo: "border-danger bg-red-50 text-danger",
  leido: "border-brand bg-brand/10 text-brand",
  en_reparacion: "border-amber-500 bg-warn-bg text-warn-fg",
  solucionado: "border-ok bg-green-50 text-ok",
};

/** Botones de estado y nota interna de un aviso. */
export function ReportActions({
  id,
  status,
  note,
  readOnly,
}: {
  id: string;
  status: ReportStatus;
  note: string | null;
  readOnly: boolean;
}) {
  const [current, setCurrent] = useState(status);
  const [text, setText] = useState(note ?? "");
  const [savedNote, setSavedNote] = useState(note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function change(next: ReportStatus) {
    if (next === current) return;
    const prev = current;
    setCurrent(next);
    setError(null);
    start(async () => {
      const r = await setReportStatus(id, next);
      if (!r.ok) {
        setCurrent(prev);
        setError(r.error);
      }
    });
  }

  function save() {
    setError(null);
    start(async () => {
      const r = await saveReportNote(id, text);
      if (r.ok) setSavedNote(text);
      else setError(r.error);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Estado del aviso">
        {REPORT_STATUS.map((s) => (
          <button
            key={s.key}
            type="button"
            disabled={readOnly || pending}
            onClick={() => change(s.key)}
            aria-pressed={current === s.key}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition disabled:cursor-not-allowed ${
              current === s.key ? TONE[s.key] : "border-line text-muted hover:bg-bg"
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>
      {!readOnly && (
        <div className="flex gap-2">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={1000}
            placeholder="Nota interna (ej. OT 1234, se cambió el interruptor)"
            className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm outline-none focus:border-brand"
          />
          {text !== savedNote && (
            <button type="button" onClick={save} disabled={pending} className="btn px-3 py-1.5">
              Guardar
            </button>
          )}
        </div>
      )}
      {readOnly && savedNote && <p className="text-sm text-muted">Nota: {savedNote}</p>}
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}
