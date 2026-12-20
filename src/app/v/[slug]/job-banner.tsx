"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, ClipboardCheck, Image as ImageIcon, X } from "lucide-react";
import { JOB_LEVEL_LABEL, JOB_PHOTOS_MAX, type JobLevel, type TaskState } from "@/lib/jobs";
import { shrinkImage } from "@/lib/shrink-image";

export type BannerJob = {
  id: string;
  serial: string | null;
  location: string | null;
  level: JobLevel;
  instructions: string | null;
  checklist: string[];
  created: string;
};

const jobBoard = (j: BannerJob) => [j.serial, j.location].filter(Boolean).join(" · ") || null;

const NAME_KEY = "petrus-qr:tecnico";

/**
 * Franja verde bajo el encabezado del visor cuando hay trabajos de
 * mantenimiento pendientes en tableros de este tipo (todos comparten el QR).
 * El técnico busca el serial del tablero donde está, abre su trabajo y lo
 * cierra con su nombre, fotos de antes y después y el resultado de cada tarea.
 */
export function JobBanner({ slug, jobs }: { slug: string; jobs: BannerJob[] }) {
  const [open, setOpen] = useState<BannerJob | "list" | null>(null);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [find, setFind] = useState("");
  const left = jobs.filter((j) => !closed.has(j.id));
  const q = find.trim().toUpperCase();
  const found = q ? left.filter((j) => [j.serial, j.location].some((v) => v?.toUpperCase().includes(q))) : left;
  const boards = new Set(left.map((j) => j.serial ?? j.id)).size;
  if (!left.length && !open) return null;

  return (
    <>
      {left.length > 0 && (
        <button
          type="button"
          onClick={() => setOpen(left.length === 1 ? left[0] : "list")}
          className="flex w-full shrink-0 items-center gap-2 bg-emerald-600 px-4 py-2 text-left text-sm font-medium text-white hover:bg-emerald-500"
        >
          <ClipboardCheck size={18} className="shrink-0" />
          <span className="min-w-0 flex-1 truncate">
            {left.length === 1
              ? `Trabajo planificado${left[0].serial ? ` · tablero ${left[0].serial}` : ""}`
              : `${left.length} trabajos planificados${boards > 1 ? ` en ${boards} tableros` : ""}`}
          </span>
          <span className="shrink-0 rounded-full bg-white/20 px-2.5 py-0.5 text-xs">Ver</span>
        </button>
      )}
      {open === "list" && (
        <Sheet title="Trabajos planificados" onClose={() => setOpen(null)}>
          <div className="flex flex-col gap-3 overflow-y-auto p-4">
            <p className="text-sm text-neutral-600">Elige el tablero donde estás: busca el serial que aparece en su placa.</p>
            {left.length > 4 && (
              <input
                value={find}
                onChange={(e) => setFind(e.target.value)}
                placeholder="Serial del tablero, ej. TC-014"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                className="rounded-lg border border-neutral-300 px-3 py-2.5 text-base outline-none focus:border-brand"
              />
            )}
            <ul className="flex flex-col gap-2">
              {found.map((j) => (
                <li key={j.id}>
                  <button type="button" onClick={() => setOpen(j)} className="w-full rounded-lg border border-neutral-300 p-3 text-left hover:bg-neutral-50">
                    <span className="block font-medium">
                      {j.serial ? <span className="font-mono">{j.serial}</span> : "Tablero sin serial"}
                      <span className="font-normal text-neutral-500"> · {JOB_LEVEL_LABEL[j.level]}</span>
                    </span>
                    <span className="block text-xs text-neutral-500">
                      {j.location ? `${j.location} · ` : ""}desde {j.created} · {j.checklist.length} tareas
                    </span>
                  </button>
                </li>
              ))}
              {!found.length && <li className="text-sm text-neutral-500">Ningún trabajo pendiente con ese serial.</li>}
            </ul>
          </div>
        </Sheet>
      )}
      {open && open !== "list" && (
        <JobForm
          slug={slug}
          job={open}
          onClose={() => setOpen(null)}
          onDone={() => setClosed((c) => new Set(c).add(open.id))}
        />
      )}
    </>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[94dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-white text-neutral-900 shadow-2xl sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3">
          <h2 className="font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="rounded-full p-1.5 hover:bg-neutral-100">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

type Shot = { blob: Blob; url: string };

function JobForm({
  slug,
  job,
  onClose,
  onDone,
}: {
  slug: string;
  job: BannerJob;
  onClose: () => void;
  onDone: () => void;
}) {
  const [states, setStates] = useState<(TaskState | null)[]>(() => job.checklist.map(() => null));
  const [before, setBefore] = useState<Shot[]>([]);
  const [after, setAfter] = useState<Shot[]>([]);
  const [result, setResult] = useState<"realizado" | "parcial" | "no_realizado" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [saved] = useState(() => {
    try {
      const v = JSON.parse(localStorage.getItem(NAME_KEY) ?? "{}");
      return { name: String(v.name ?? ""), phone: String(v.phone ?? "") };
    } catch {
      return { name: "", phone: "" };
    }
  });

  const unmarked = states.filter((s) => !s).length;
  const board = jobBoard(job);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!before.length) return setError("Agrega al menos una foto de cómo estaba (antes).");
    if (!result) return setError("Indica cómo quedó el trabajo.");
    if (result !== "no_realizado" && !after.length) return setError("Agrega al menos una foto de cómo quedó (después).");
    if (result === "realizado" && unmarked) return setError("Marca todas las tareas o elige «Realizado parcial».");

    const fd = new FormData(e.currentTarget);
    fd.set("job_id", job.id);
    fd.set("result", result);
    states.forEach((s, i) => fd.set(`task_${i}`, s ?? "pendiente"));
    before.forEach((p, i) => fd.append("before", p.blob, `antes-${i + 1}.jpg`));
    after.forEach((p, i) => fd.append("after", p.blob, `despues-${i + 1}.jpg`));

    setBusy(true);
    try {
      const res = await fetch(`/v/${encodeURIComponent(slug)}/trabajo`, { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No se pudo guardar");
      try {
        localStorage.setItem(NAME_KEY, JSON.stringify({ name: fd.get("done_by") ?? "", phone: fd.get("done_phone") ?? "" }));
      } catch {}
      setDone(true);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet title={JOB_LEVEL_LABEL[job.level]} onClose={onClose}>
      {done ? (
        <div className="flex flex-col items-center gap-3 p-8 text-center">
          <CheckCircle2 size={44} className="text-ok" />
          <p className="text-lg font-semibold">Trabajo registrado</p>
          <p className="text-sm text-neutral-600">El responsable del tablero ya lo ve en su panel, con tus fotos. Gracias.</p>
          <button type="button" onClick={onClose} className="btn btn-primary mt-2">
            Volver al plano
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-5 overflow-y-auto p-4">
          <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
            {board && <p className="font-semibold">Tablero {board}</p>}
            <p>Planificado desde el {job.created}.{job.serial ? " Revisa que el serial coincida con la placa del tablero." : ""}</p>
            {job.instructions && <p className="mt-1 whitespace-pre-wrap">{job.instructions}</p>}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="field">
              <label htmlFor="j-name">Tu nombre</label>
              <input id="j-name" name="done_by" required maxLength={120} defaultValue={saved.name} autoComplete="name" />
            </div>
            <div className="field">
              <label htmlFor="j-phone">Teléfono</label>
              <input id="j-phone" name="done_phone" type="tel" maxLength={40} defaultValue={saved.phone} autoComplete="tel" />
            </div>
          </div>

          <PhotoPicker title="1. Fotos de cómo estaba (antes)" shots={before} setShots={setBefore} onError={setError} />

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 flex w-full items-center justify-between text-sm font-medium">
              <span>2. Tareas</span>
              <button type="button" className="text-xs font-normal text-brand underline" onClick={() => setStates(states.map((s) => s ?? "hecho"))}>
                Marcar el resto como hechas
              </button>
            </legend>
            {job.checklist.map((t, i) => (
              <div key={i} className="rounded-lg border border-neutral-200 p-2.5">
                <p className="mb-2 text-sm">{t}</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(["hecho", "no_aplica", "pendiente"] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setStates(states.map((x, k) => (k === i ? s : x)))}
                      aria-pressed={states[i] === s}
                      className={`rounded-md border px-2 py-1.5 text-xs font-medium ${
                        states[i] === s
                          ? s === "hecho"
                            ? "border-ok bg-green-50 text-ok"
                            : s === "pendiente"
                              ? "border-danger bg-red-50 text-danger"
                              : "border-neutral-500 bg-neutral-100"
                          : "border-neutral-300 text-neutral-500"
                      }`}
                    >
                      {s === "hecho" ? "Hecho" : s === "no_aplica" ? "No aplica" : "Quedó pendiente"}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </fieldset>

          <PhotoPicker title="3. Fotos de cómo quedó (después)" shots={after} setShots={setAfter} onError={setError} />

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">4. ¿Cómo quedó?</legend>
            {(
              [
                ["realizado", "Realizado completo"],
                ["parcial", "Realizado parcial (quedaron tareas pendientes)"],
                ["no_realizado", "No se pudo realizar"],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className={`flex items-center gap-2 rounded-lg border p-2.5 text-sm ${result === k ? "border-brand bg-brand/5" : "border-neutral-300"}`}>
                <input type="radio" name="result_choice" checked={result === k} onChange={() => setResult(k)} className="accent-brand" />
                {label}
              </label>
            ))}
          </fieldset>

          <div className="field">
            <label htmlFor="j-comment">Comentario{result && result !== "realizado" ? " (obligatorio: qué faltó o por qué)" : " (opcional)"}</label>
            <textarea id="j-comment" name="comment" rows={3} maxLength={2000} required={!!result && result !== "realizado"} />
          </div>

          <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
          {error && <p className="text-sm text-danger">{error}</p>}
          <button className="btn btn-primary py-3 text-base" disabled={busy}>
            {busy ? "Guardando…" : "Guardar trabajo"}
          </button>
        </form>
      )}
    </Sheet>
  );
}

function PhotoPicker({
  title,
  shots,
  setShots,
  onError,
}: {
  title: string;
  shots: Shot[];
  setShots: (s: Shot[]) => void;
  onError: (e: string | null) => void;
}) {
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);
  const full = shots.length >= JOB_PHOTOS_MAX;

  async function add(files: FileList | null) {
    if (!files?.length) return;
    onError(null);
    const next = [...shots];
    for (const f of Array.from(files).slice(0, JOB_PHOTOS_MAX - shots.length)) {
      try {
        // Más chicas que en avisos: van hasta 8 fotos en un solo envío.
        const blob = await shrinkImage(f, 1280, 0.72);
        next.push({ blob, url: URL.createObjectURL(blob) });
      } catch {
        onError("No se pudo usar una de las fotos. Prueba con otra.");
      }
    }
    setShots(next);
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">
        {title} <span className="font-normal text-neutral-500">({shots.length}/{JOB_PHOTOS_MAX})</span>
      </p>
      {shots.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {shots.map((s, i) => (
            <div key={s.url} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- vista previa local */}
              <img src={s.url} alt={`Foto ${i + 1}`} className="h-20 w-20 rounded-lg object-cover" />
              <button
                type="button"
                aria-label="Quitar foto"
                onClick={() => {
                  URL.revokeObjectURL(s.url);
                  setShots(shots.filter((_, k) => k !== i));
                }}
                className="absolute -right-1.5 -top-1.5 grid size-6 place-items-center rounded-full bg-neutral-900 text-white"
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
      {!full && (
        <div className="grid grid-cols-2 gap-2">
          <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
          <input ref={galRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
          <button type="button" className="btn" onClick={() => camRef.current?.click()}>
            <Camera size={16} /> Tomar foto
          </button>
          <button type="button" className="btn" onClick={() => galRef.current?.click()}>
            <ImageIcon size={16} /> Galería
          </button>
        </div>
      )}
    </div>
  );
}
