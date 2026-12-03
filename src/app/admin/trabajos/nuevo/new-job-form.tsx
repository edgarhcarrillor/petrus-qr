"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { submitKeepingValues } from "@/lib/forms";
import { HOURS_MODES, JOB_LEVELS, type JobLevel } from "@/lib/jobs";
import { createJobs } from "../actions";

export type BoardOption = { id: string; title: string; serial: string | null; location: string | null; client: string | null };

/** Nuevo trabajo: tableros, nivel (con su lista de tareas editable), instrucciones y horario. */
export function NewJobForm({ boards }: { boards: BoardOption[] }) {
  const [result, action, pending] = useActionState(createJobs, null);
  const [level, setLevel] = useState<JobLevel>("menor");
  const [tasks, setTasks] = useState(JOB_LEVELS[0].tasks.join("\n"));
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState("");

  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return f
      ? boards.filter((b) => [b.title, b.serial, b.location, b.client].some((v) => v?.toLowerCase().includes(f)))
      : boards;
  }, [boards, filter]);

  if (result?.ok) {
    return (
      <div className="card flex flex-col items-start gap-3 p-6">
        <p className="text-lg font-semibold text-ok">{result.message} ✓</p>
        <p className="text-sm text-muted">
          Ya aparecen como «Trabajo pendiente» al escanear el QR de cada tablero.
        </p>
        <div className="flex gap-2">
          <Link href="/admin/trabajos" className="btn btn-primary">
            Ver trabajos
          </Link>
          <button type="button" className="btn" onClick={() => window.location.reload()}>
            Crear otro
          </button>
        </div>
      </div>
    );
  }

  function pickLevel(l: JobLevel) {
    setLevel(l);
    setTasks(JOB_LEVELS.find((x) => x.key === l)!.tasks.join("\n"));
  }

  function toggle(id: string) {
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  return (
    <form onSubmit={submitKeepingValues(action)} className="flex flex-col gap-6">
      <section className="card flex flex-col gap-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">
            1. Tableros <span className="font-normal text-muted">({picked.size} elegidos)</span>
          </h2>
          <div className="flex gap-2 text-sm">
            <button type="button" className="text-brand underline" onClick={() => setPicked(new Set(shown.map((b) => b.id)))}>
              Elegir {filter ? "los filtrados" : "todos"}
            </button>
            <button type="button" className="text-muted underline" onClick={() => setPicked(new Set())}>
              Ninguno
            </button>
          </div>
        </div>
        <p className="text-xs text-muted">
          ¿Muchos tableros?{" "}
          <Link href="/admin/tableros/importar" className="text-brand underline">
            Cárgalos desde un CSV
          </Link>
          .
        </p>
        {boards.length > 8 && (
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filtrar por serie, nombre, ubicación o cliente"
            className="rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand"
          />
        )}
        {!boards.length ? (
          <p className="text-sm text-muted">
            Aún no tienes tableros.{" "}
            <Link href="/admin/tableros/importar" className="text-brand underline">
              Impórtalos desde un CSV
            </Link>{" "}
            o crea un QR por tablero.
          </p>
        ) : (
          <ul className="max-h-80 divide-y divide-line overflow-y-auto rounded-lg border border-line">
            {shown.map((b) => (
              <li key={b.id}>
                <label className="flex cursor-pointer items-start gap-3 p-3 hover:bg-bg">
                  <input
                    type="checkbox"
                    checked={picked.has(b.id)}
                    onChange={() => toggle(b.id)}
                    className="mt-1 size-4 accent-brand"
                  />
                  <span className="min-w-0 text-sm">
                    <span className="font-medium">
                      {b.serial ? <span className="font-mono">{b.serial}</span> : null}
                      {b.serial ? " · " : ""}
                      {b.title}
                    </span>
                    <span className="block text-muted">
                      {[b.location, b.client].filter(Boolean).join(" · ") || "Sin ubicación (agrégala en la configuración del QR)"}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card flex flex-col gap-3 p-5">
        <h2 className="font-semibold">2. Nivel de mantenimiento</h2>
        {[...picked].map((id) => (
          <input key={id} type="hidden" name="qr_id" value={id} />
        ))}
        <input type="hidden" name="level" value={level} />
        <div className="grid gap-2 sm:grid-cols-3">
          {JOB_LEVELS.map((l) => (
            <button
              key={l.key}
              type="button"
              onClick={() => pickLevel(l.key)}
              aria-pressed={level === l.key}
              className={`rounded-xl border p-3 text-left ${level === l.key ? "border-brand bg-brand/5 ring-2 ring-brand/20" : "border-line"}`}
            >
              <span className="block font-medium">{l.label}</span>
              <span className="block text-xs text-muted">{l.detail}</span>
            </button>
          ))}
        </div>
        <label className="field">
          <span>Tareas (una por línea; puedes agregar, quitar o cambiar)</span>
          <textarea name="tasks" value={tasks} onChange={(e) => setTasks(e.target.value)} rows={10} className="font-mono text-sm" />
        </label>
      </section>

      <section className="card flex flex-col gap-3 p-5">
        <h2 className="font-semibold">3. Detalles</h2>
        <label className="field">
          <span>Instrucciones para el técnico (opcional)</span>
          <textarea name="instructions" rows={3} maxLength={2000} placeholder="Ej. coordinar corte con el jefe de turno; llevar repuestos de burletes" />
        </label>
        <fieldset className="flex flex-col gap-1.5 text-sm">
          <legend className="mb-1 font-medium">Horario para contar el tiempo de atención</legend>
          {HOURS_MODES.map((h, i) => (
            <label key={h.key} className="flex items-center gap-2">
              <input type="radio" name="hours_mode" value={h.key} defaultChecked={i === 0} className="accent-brand" />
              {h.label}
            </label>
          ))}
          <span className="text-xs text-muted">Fuera de ese horario el reloj no corre (por ejemplo, si no hay turno de noche).</span>
        </fieldset>
      </section>

      {result && !result.ok && <p className="text-sm text-danger">{result.error}</p>}
      <button className="btn btn-primary self-start" disabled={pending || !picked.size}>
        {pending ? "Creando…" : picked.size > 1 ? `Crear ${picked.size} trabajos` : "Crear trabajo"}
      </button>
    </form>
  );
}
