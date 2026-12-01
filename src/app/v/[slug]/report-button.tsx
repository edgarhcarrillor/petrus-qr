"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, Image as ImageIcon, MessageSquareWarning, X } from "lucide-react";
import { REPORT_CATEGORY, REPORT_PHOTO_MAX_BYTES, type ReportCategory } from "@/lib/reports";
import { readViewer } from "./viewer-bus";

const NAME_KEY = "petrus-qr:tecnico";

/**
 * «Reportar» en el encabezado del visor: el técnico deja un aviso al dueño
 * del plano (retroalimentación de terreno). Llega con la marquilla buscada y
 * la hoja que estaba mirando. La foto se reduce en el teléfono antes de subir.
 */
export function ReportButton({ slug }: { slug: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex shrink-0 items-center gap-1.5 rounded-full bg-amber-400 px-3 py-1.5 text-xs font-semibold text-neutral-900 hover:bg-amber-300"
      >
        <MessageSquareWarning size={15} />
        Reportar
      </button>
      {open && <ReportDialog slug={slug} onClose={() => setOpen(false)} />}
    </>
  );
}

function ReportDialog({ slug, onClose }: { slug: string; onClose: () => void }) {
  const [ctx] = useState(readViewer);
  const [category, setCategory] = useState<ReportCategory | null>(null);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  // El diálogo solo se monta en el navegador (al tocar «Reportar»): localStorage está disponible.
  const [saved] = useState(() => {
    try {
      const v = JSON.parse(localStorage.getItem(NAME_KEY) ?? "{}");
      return { name: String(v.name ?? ""), phone: String(v.phone ?? "") };
    } catch {
      return { name: "", phone: "" };
    }
  });
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => () => void (photo && URL.revokeObjectURL(photo.url)), [photo]);

  async function pickPhoto(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const blob = await shrink(file);
      if (blob.size > REPORT_PHOTO_MAX_BYTES) throw new Error();
      setPhoto({ blob, url: URL.createObjectURL(blob) });
    } catch {
      setError("No se pudo usar esa foto. Prueba con otra.");
    }
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!category) return setError("Elige el tipo de aviso");
    const fd = new FormData(e.currentTarget);
    fd.set("category", category);
    if (photo) fd.set("photo", photo.blob, "foto.jpg");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/v/${encodeURIComponent(slug)}/aviso`, { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No se pudo enviar el aviso");
      try {
        localStorage.setItem(
          NAME_KEY,
          JSON.stringify({ name: fd.get("reporter_name") ?? "", phone: fd.get("reporter_phone") ?? "" }),
        );
      } catch {}
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo enviar el aviso");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-white text-neutral-900 shadow-2xl sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3">
          <h2 id="report-title" className="font-semibold">
            Reportar al responsable del plano
          </h2>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="rounded-full p-1.5 hover:bg-neutral-100">
            <X size={20} />
          </button>
        </div>

        {done ? (
          <div className="flex flex-col items-center gap-3 p-8 text-center">
            <CheckCircle2 size={44} className="text-ok" />
            <p className="text-lg font-semibold">Aviso enviado</p>
            <p className="text-sm text-neutral-600">El responsable del plano lo recibe en su panel. Gracias por avisar.</p>
            <button type="button" onClick={onClose} className="btn btn-primary mt-2">
              Volver al plano
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-4 overflow-y-auto p-4">
            <fieldset>
              <legend className="mb-2 text-sm font-medium">¿Qué encontraste?</legend>
              <div className="grid grid-cols-2 gap-2">
                {REPORT_CATEGORY.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => setCategory(c.key)}
                    aria-pressed={category === c.key}
                    className={`rounded-lg border px-3 py-2.5 text-left text-sm font-medium ${
                      category === c.key ? "border-brand bg-brand/10 ring-2 ring-brand/20" : "border-neutral-300"
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              {category && (
                <p className="mt-1.5 text-xs text-neutral-500">{REPORT_CATEGORY.find((c) => c.key === category)?.hint}</p>
              )}
            </fieldset>

            <div className="grid grid-cols-2 gap-2">
              <div className="field">
                <label htmlFor="r-serial">N° de serie del tablero</label>
                <input
                  id="r-serial"
                  name="board_serial"
                  maxLength={60}
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="Placa del tablero"
                />
              </div>
              <div className="field">
                <label htmlFor="r-marquilla">Marquilla o tag</label>
                <input
                  id="r-marquilla"
                  name="marquilla"
                  defaultValue={ctx.marquilla ?? ""}
                  maxLength={40}
                  autoCapitalize="characters"
                  autoCorrect="off"
                  placeholder="ej. Q1, 503"
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="r-message">Detalle</label>
              <textarea
                id="r-message"
                name="message"
                required
                minLength={3}
                maxLength={1000}
                rows={3}
                placeholder="Qué viste, dónde y si quedó algo pendiente"
              />
            </div>

            <div>
              {/* Dos entradas: una abre directo la cámara y la otra la galería del teléfono. */}
              <input
                ref={cameraRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  pickPhoto(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  pickPhoto(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <p className="mb-1.5 text-sm font-medium">Foto de la falla (opcional)</p>
              {photo ? (
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element -- vista previa local */}
                  <img src={photo.url} alt="Foto adjunta" className="h-20 w-20 rounded-lg object-cover" />
                  <button type="button" onClick={() => setPhoto(null)} className="text-sm text-danger underline">
                    Quitar foto
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => cameraRef.current?.click()} className="btn">
                    <Camera size={16} /> Tomar foto
                  </button>
                  <button type="button" onClick={() => fileRef.current?.click()} className="btn">
                    <ImageIcon size={16} /> Galería
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="field">
                <label htmlFor="r-name">Tu nombre</label>
                <input id="r-name" name="reporter_name" maxLength={80} defaultValue={saved.name} autoComplete="name" />
              </div>
              <div className="field">
                <label htmlFor="r-phone">Teléfono</label>
                <input
                  id="r-phone"
                  name="reporter_phone"
                  type="tel"
                  maxLength={40}
                  defaultValue={saved.phone}
                  autoComplete="tel"
                />
              </div>
            </div>

            {ctx.page && <input type="hidden" name="page_label" value={ctx.page} />}
            <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />

            {ctx.page && <p className="text-xs text-neutral-500">Hoja: {ctx.page}</p>}
            {error && <p className="text-sm text-danger">{error}</p>}

            <button className="btn btn-primary py-3 text-base" disabled={busy}>
              {busy ? "Enviando…" : "Enviar aviso"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

/** Reduce la foto a máx. 1600 px y la pasa a JPEG (las fotos de teléfono pesan varios MB). */
async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), "image/jpeg", 0.8),
  );
}
