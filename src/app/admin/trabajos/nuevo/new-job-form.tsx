"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
import { submitKeepingValues } from "@/lib/forms";
import { HOURS_MODES, JOB_LEVELS, type JobLevel } from "@/lib/jobs";
import { createJobs } from "../actions";

export type BoardGroup = {
  qrId: string;
  title: string;
  client: string | null;
  boards: { id: string; serial: string; name: string | null; location: string | null }[];
};

/**
 * Nuevo trabajo: tableros agrupados por tipo (QR) — todo el tipo de una vez o
 * tablero por tablero —, nivel (con su lista de tareas editable),
 * instrucciones y horario.
 */
export function NewJobForm({ groups, preselectQr }: { groups: BoardGroup[]; preselectQr: string | null }) {
  const [result, action, pending] = useActionState(createJobs, null);
  const [level, setLevel] = useState<JobLevel>("menor");
  const [tasks, setTasks] = useState(JOB_LEVELS[0].tasks.join("\n"));
  const [picked, setPicked] = useState<Set<string>>(
    () => new Set(groups.find((g) => g.qrId === preselectQr)?.boards.map((b) => b.id) ?? []),
  );
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set(preselectQr ? [preselectQr] : []));
  const [filter, setFilter] = useState("");

  if (result?.ok) {
    return (
      <div className="card flex flex-col items-start gap-3 p-6">
        <p className="text-lg font-semibold text-ok">{result.message} ✓</p>
        <p className="text-sm text-muted">Ya aparecen como «Trabajo planificado» al escanear el QR de cada tipo de tablero.</p>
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

  if (!groups.length) {
    return (
      <p className="card p-5 text-sm text-muted">
        Aún no tienes tableros cargados. Entra a un QR en{" "}
        <Link href="/admin" className="text-brand underline">
          Mis QR
        </Link>{" "}
        → <strong>Tableros</strong> y carga sus seriales (a mano o con un CSV).
      </p>
    );
  }

  const f = filter.trim().toLowerCase();
  const match = (b: BoardGroup["boards"][number]) => !f || [b.serial, b.name, b.location].some((v) => v?.toLowerCase().includes(f));

  function setMany(ids: string[], on: boolean) {
    setPicked((p) => {
      const n = new Set(p);
      for (const id of ids) {
        if (on) n.add(id);
        else n.delete(id);
      }
      return n;
    });
  }
  function toggleOpen(id: string) {
    setOpenGroups((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }
  function pickLevel(l: JobLevel) {
    setLevel(l);
    setTasks(JOB_LEVELS.find((x) => x.key === l)!.tasks.join("\n"));
  }

  const typesPicked = groups.filter((g) => g.boards.some((b) => picked.has(b.id))).length;

  return (
    <form onSubmit={submitKeepingValues(action)} className="flex flex-col gap-6">
      <section className="card flex flex-col gap-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">
            1. Tableros{" "}
            <span className="font-normal text-muted">
              ({picked.size} elegidos{typesPicked > 1 ? ` en ${typesPicked} tipos` : ""})
            </span>
          </h2>
          <button type="button" className="text-sm text-muted underline" onClick={() => setPicked(new Set())}>
            Quitar todos
          </button>
        </div>
        <input
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            if (e.target.value.trim()) setOpenGroups(new Set(groups.map((g) => g.qrId)));
          }}
          placeholder="Buscar por serial, nombre o ubicación"
          className="rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand"
        />
        <ul className="flex max-h-[28rem] flex-col divide-y divide-line overflow-y-auto rounded-lg border border-line">
          {groups.map((g) => {
            const visible = g.boards.filter(match);
            if (f && !visible.length) return null;
            const n = g.boards.filter((b) => picked.has(b.id)).length;
            const all = n === g.boards.length;
            const open = openGroups.has(g.qrId);
            return (
              <li key={g.qrId}>
                <div className="flex items-center gap-3 bg-bg/60 p-3">
                  <input
                    type="checkbox"
                    checked={all}
                    ref={(el) => {
                      if (el) el.indeterminate = n > 0 && !all;
                    }}
                    onChange={() => setMany(g.boards.map((b) => b.id), !all)}
                    aria-label={`Elegir todos los tableros de ${g.title}`}
                    className="size-4 accent-brand"
                  />
                  <button type="button" onClick={() => toggleOpen(g.qrId)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                    {open ? <ChevronDown size={16} className="shrink-0" /> : <ChevronRight size={16} className="shrink-0" />}
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{g.title}</span>
                      <span className="block text-xs text-muted">
                        {g.client ? `${g.client} · ` : ""}
                        {n ? `${n} de ${g.boards.length} elegidos` : `${g.boards.length} tableros`}
                      </span>
                    </span>
                  </button>
                </div>
                {open && (
                  <ul className="divide-y divide-line">
                    {visible.map((b) => (
                      <li key={b.id}>
                        <label className="flex cursor-pointer items-start gap-3 py-2 pl-10 pr-3 hover:bg-bg">
                          <input
                            type="checkbox"
                            checked={picked.has(b.id)}
                            onChange={() => setMany([b.id], !picked.has(b.id))}
                            className="mt-0.5 size-4 accent-brand"
                          />
                          <span className="min-w-0 text-sm">
                            <span className="font-mono font-medium">{b.serial}</span>
                            {b.name ? ` · ${b.name}` : ""}
                            {b.location && <span className="block text-muted">{b.location}</span>}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-muted">
          Marca el tipo para elegir todos sus tableros, o ábrelo para elegir tablero por tablero.
        </p>
      </section>

      <section className="card flex flex-col gap-3 p-5">
        <h2 className="font-semibold">2. Nivel de mantenimiento</h2>
        {[...picked].map((id) => (
          <input key={id} type="hidden" name="board_id" value={id} />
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
        {pending ? "Publicando…" : picked.size > 1 ? `Publicar ${picked.size} trabajos` : "Publicar trabajo"}
      </button>
    </form>
  );
}
