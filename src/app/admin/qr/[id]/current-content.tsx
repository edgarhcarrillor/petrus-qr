"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CopyPlus, Eye, Pencil, Upload } from "lucide-react";
import { KIND_LABEL } from "@/lib/constants";
import { fecha } from "@/lib/format";
import type { QrVersion } from "@/lib/types";
import { reviseVersion } from "../../actions";
import { ContentEditor } from "./content-editor";

type Mode = "view" | "edit" | "revision" | "new";

/**
 * Lo que muestra hoy el QR, con «Ver» y «Editar». Editar reutiliza lo publicado
 * (sin volver a subir el archivo) y guarda una versión nueva; la anterior queda
 * en el historial. Publicar otro archivo es una acción aparte.
 */
export function CurrentContent({
  qrId,
  slug,
  ownerId,
  title,
  version,
  readOnly,
  featSearch,
}: {
  qrId: string;
  slug: string;
  ownerId: string;
  title: string;
  version: QrVersion | null;
  readOnly: boolean;
  featSearch: boolean;
}) {
  const [mode, setMode] = useState<Mode>("view");

  if (!version) {
    return <ContentEditor qrId={qrId} ownerId={ownerId} readOnly={readOnly} featSearch={featSearch} />;
  }
  if (mode === "new") {
    return (
      <ContentEditor
        qrId={qrId}
        ownerId={ownerId}
        readOnly={readOnly}
        featSearch={featSearch}
        onCancel={() => setMode("view")}
      />
    );
  }
  if (mode === "revision" && (version.kind === "pdf" || version.kind === "image")) {
    return (
      <ContentEditor
        qrId={qrId}
        ownerId={ownerId}
        readOnly={readOnly}
        featSearch={featSearch}
        onCancel={() => setMode("view")}
        revision={{
          kind: version.kind,
          note: version.body ?? "",
          searchable: version.searchable,
          pageNames: version.pages.map((p) => p.name ?? ""),
        }}
      />
    );
  }
  if (mode === "edit") {
    return (
      <EditForm
        qrId={qrId}
        title={title}
        version={version}
        featSearch={featSearch}
        onClose={() => setMode("view")}
      />
    );
  }

  const named = version.pages.filter((p) => p.name);
  return (
    <div className="card p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold">Contenido actual</h2>
          <p className="text-sm text-muted">
            {KIND_LABEL[version.kind]}
            {version.pages.length > 0 && ` · ${version.pages.length} pág.`}
            {version.searchable && " · 🔎 buscador"} · publicado {fecha(version.created_at)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a className="btn" href={`/v/${slug}`} target="_blank" rel="noreferrer">
            <Eye size={16} /> Ver
          </a>
          {!readOnly && (
            <button type="button" className="btn btn-primary" onClick={() => setMode("edit")}>
              <Pencil size={16} /> Editar
            </button>
          )}
          {!readOnly && (version.kind === "pdf" || version.kind === "image") && (
            <button
              type="button"
              className="btn"
              onClick={() => setMode("revision")}
              title="Subir un archivo nuevo con la misma nota, buscador y nombres de hoja"
            >
              <CopyPlus size={16} /> Nueva revisión
            </button>
          )}
        </div>
      </div>

      <dl className="grid gap-2 rounded-lg bg-bg p-3 text-sm sm:grid-cols-[9rem_1fr]">
        <dt className="text-muted">Nombre</dt>
        <dd className="font-medium">{title}</dd>
        {version.kind === "link" && (
          <>
            <dt className="text-muted">Link</dt>
            <dd className="truncate">{version.link_url}</dd>
          </>
        )}
        {version.kind === "text" && (
          <>
            <dt className="text-muted">Texto</dt>
            <dd className="line-clamp-4 whitespace-pre-wrap">{version.body}</dd>
          </>
        )}
        {(version.kind === "pdf" || version.kind === "image") && (
          <>
            <dt className="text-muted">Nota visible</dt>
            <dd>{version.body || <span className="text-muted">—</span>}</dd>
            {version.original_name && (
              <>
                <dt className="text-muted">Archivo</dt>
                <dd className="truncate">{version.original_name}</dd>
              </>
            )}
            {named.length > 0 && (
              <>
                <dt className="text-muted">Hojas</dt>
                <dd>
                  <ol className="list-inside list-decimal">
                    {version.pages.map((p, i) => (
                      <li key={i} className="truncate">{p.name || `Hoja ${i + 1}`}</li>
                    ))}
                  </ol>
                </dd>
              </>
            )}
          </>
        )}
      </dl>

      {!readOnly && (
        <button
          type="button"
          className="mt-4 flex items-center gap-1.5 text-sm text-muted hover:text-fg hover:underline"
          onClick={() => setMode("new")}
        >
          <Upload size={14} /> Publicar otro archivo, link o texto…
        </button>
      )}
    </div>
  );
}

function EditForm({
  qrId,
  title,
  version,
  featSearch,
  onClose,
}: {
  qrId: string;
  title: string;
  version: QrVersion;
  featSearch: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const isFile = version.kind === "pdf" || version.kind === "image";
  const canSearch = version.kind === "pdf" && featSearch && !!version.index_path;

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setError(null);
    start(async () => {
      const r = await reviseVersion({
        qrId,
        fromVersionId: version.id,
        title: String(fd.get("title") ?? ""),
        body: String(fd.get("body") ?? ""),
        linkUrl: String(fd.get("link") ?? ""),
        pageNames: isFile ? version.pages.map((_, i) => String(fd.get(`page-${i}`) ?? "")) : undefined,
        searchable: fd.get("searchable") === "on",
      });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      router.refresh();
      onClose();
    });
  }

  return (
    <form onSubmit={onSubmit} className="card flex flex-col gap-4 p-5">
      <div>
        <h2 className="font-semibold">Editar contenido</h2>
        <p className="text-sm text-muted">
          Se guarda como versión nueva y el QR la muestra de inmediato. La actual queda en el historial.
        </p>
      </div>

      <label className="field">
        <span>Nombre del QR</span>
        <input name="title" required maxLength={120} defaultValue={title} />
      </label>

      {version.kind === "link" && (
        <label className="field">
          <span>URL de destino</span>
          <input name="link" type="url" required defaultValue={version.link_url ?? ""} />
        </label>
      )}
      {version.kind === "text" && (
        <label className="field">
          <span>Texto</span>
          <textarea name="body" rows={8} required maxLength={20000} defaultValue={version.body ?? ""} />
        </label>
      )}
      {isFile && (
        <>
          <label className="field">
            <span>
              Nota visible <span className="font-normal text-muted">(opcional)</span>
            </span>
            <input
              name="body"
              maxLength={500}
              defaultValue={version.body ?? ""}
              placeholder="Ej: Rev. G — actualizado nov 2026"
            />
          </label>
          {version.pages.length > 0 && (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-medium">Nombre de cada hoja</legend>
              {version.pages.map((p, i) => (
                <label key={i} className="flex items-center gap-2 text-sm">
                  <span className="w-14 shrink-0 text-muted">Hoja {i + 1}</span>
                  <input
                    name={`page-${i}`}
                    maxLength={90}
                    defaultValue={p.name ?? ""}
                    placeholder={`Hoja ${i + 1}`}
                    className="min-w-0 flex-1"
                  />
                </label>
              ))}
            </fieldset>
          )}
          {version.kind === "pdf" && featSearch && (
            <label className={`flex items-start gap-3 rounded-lg border border-line p-3 text-sm ${canSearch ? "" : "opacity-60"}`}>
              <input
                name="searchable"
                type="checkbox"
                className="mt-0.5 size-4 accent-brand"
                defaultChecked={version.searchable}
                disabled={!canSearch}
              />
              <span>
                <span className="font-medium">Buscador de marquillas</span>
                <span className="block text-muted">
                  {canSearch
                    ? "El electricista puede buscar una marquilla o tag en el plano."
                    : "Este PDF se publicó sin el buscador. Para activarlo, publica el archivo de nuevo marcando la opción."}
                </span>
              </span>
            </label>
          )}
          <p className="text-xs text-muted">
            Las imágenes del plano y su marca de agua no cambian. Para cambiar el dibujo, publica otro archivo.
          </p>
        </>
      )}

      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex gap-2">
        <button className="btn btn-primary" disabled={pending}>
          {pending ? "Guardando…" : "Guardar y publicar"}
        </button>
        <button type="button" className="btn" onClick={onClose} disabled={pending}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
