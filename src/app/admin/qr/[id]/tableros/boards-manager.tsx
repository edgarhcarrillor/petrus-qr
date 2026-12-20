"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { Download, FileUp, Pencil, Plus, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import type { Board } from "@/lib/boards";
import { normSerial, type ParsedBoards } from "@/lib/boards-csv";
import { BOARDS_FILE_ACCEPT, readBoardsFile } from "@/lib/boards-file";
import { addBoard, deleteBoard, importBoards, updateBoard, type ImportResult } from "@/app/admin/tableros/actions";

/** Lista de tableros de un QR: filtrar, agregar, editar, quitar e importar desde CSV o Excel. */
export function BoardsManager({
  qrId,
  boards,
  limit,
  pending,
  reports,
  featJobs,
  readOnly,
}: {
  qrId: string;
  boards: Board[];
  limit: number | null;
  pending: Record<string, number>;
  reports: Record<string, number>;
  featJobs: boolean;
  readOnly: boolean;
}) {
  const [filter, setFilter] = useState("");
  const [panel, setPanel] = useState<"add" | "import" | null>(boards.length ? null : "import");
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Board | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return f ? boards.filter((b) => [b.serial, b.name, b.location, b.notes].some((v) => v?.toLowerCase().includes(f))) : boards;
  }, [boards, filter]);
  const full = limit !== null && boards.length >= limit;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm">
          <strong>{boards.length}</strong>
          {limit !== null ? ` de ${limit} tableros que permite tu plan` : " tableros"}
          {full && (
            <>
              {" · "}
              <Link href="/admin/cuenta" className="text-brand underline">
                Ampliar el plan
              </Link>
            </>
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          <Link href={`/admin/avisos?qr=${qrId}`} className="btn">
            Ver avisos
          </Link>
          {featJobs && boards.length > 0 && (
            <Link href={`/admin/trabajos?qr=${qrId}`} className="btn">
              Ver trabajos
            </Link>
          )}
          {!readOnly && (
            <>
              <button type="button" className="btn" onClick={() => setPanel(panel === "import" ? null : "import")}>
                <FileUp size={16} /> Importar CSV / Excel
              </button>
              <button type="button" className="btn btn-primary" disabled={full} onClick={() => setPanel(panel === "add" ? null : "add")}>
                <Plus size={16} /> Agregar tablero
              </button>
            </>
          )}
        </div>
      </div>

      {panel === "add" && !readOnly && <AddForm qrId={qrId} onDone={() => setPanel(null)} />}
      {panel === "import" && !readOnly && (
        <ImportPanel qrId={qrId} existing={boards} limit={limit} onClose={() => setPanel(null)} />
      )}

      {boards.length > 8 && (
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filtrar por serial, nombre, ubicación u observación"
          className="rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand"
        />
      )}

      {!boards.length ? (
        <div className="card p-8 text-center text-sm text-muted">
          Este QR aún no tiene tableros. Impórtalos desde un CSV o Excel, o agrégalos uno a uno.
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-xs text-muted">
              <tr>
                <th className="p-3">Serial</th>
                <th className="p-3">Nombre</th>
                <th className="p-3">Ubicación</th>
                <th className="p-3">Observación</th>
                <th className="p-3">Avisos</th>
                {featJobs && <th className="p-3">Trabajos</th>}
                <th className="p-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.map((b) =>
                editing === b.id ? (
                  <tr key={b.id}>
                    <td colSpan={featJobs ? 7 : 6} className="p-3">
                      <EditForm qrId={qrId} board={b} onDone={() => setEditing(null)} />
                    </td>
                  </tr>
                ) : (
                  <tr key={b.id} className="align-top">
                    <td className="p-3 font-mono font-medium">{b.serial}</td>
                    <td className="p-3">{b.name ?? ""}</td>
                    <td className="p-3">{b.location ?? ""}</td>
                    <td className="p-3 text-muted">{b.notes ?? ""}</td>
                    <td className="p-3">
                      <Link
                        href={`/admin/avisos?qr=${qrId}&tablero=${b.id}&estado=${reports[b.id] ? "abiertos" : "todos"}`}
                        className={reports[b.id] ? "font-medium text-danger underline" : "text-brand underline"}
                      >
                        {reports[b.id] ? `${reports[b.id]} abierto${reports[b.id] > 1 ? "s" : ""}` : "historial"}
                      </Link>
                    </td>
                    {featJobs && (
                      <td className="p-3">
                        <Link href={`/admin/trabajos?tablero=${b.id}&estado=todos`} className="text-brand underline">
                          {pending[b.id] ? `${pending[b.id]} pendiente${pending[b.id] > 1 ? "s" : ""}` : "historial"}
                        </Link>
                      </td>
                    )}
                    <td className="p-3">
                      {!readOnly && (
                        <span className="flex justify-end gap-1">
                          <button type="button" className="rounded p-1.5 text-muted hover:bg-bg" aria-label={`Editar ${b.serial}`} onClick={() => setEditing(b.id)}>
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            className="rounded p-1.5 text-muted hover:bg-red-50 hover:text-danger"
                            aria-label={`Quitar ${b.serial}`}
                            onClick={() => {
                              setRemoveError(null);
                              setRemoving(b);
                            }}
                          >
                            <Trash2 size={15} />
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
          {!shown.length && <p className="p-4 text-sm text-muted">Ningún tablero coincide con el filtro.</p>}
        </div>
      )}

      {removing && (
        <ConfirmDialog
          title={`¿Quitar el tablero ${removing.serial}?`}
          confirmLabel="Sí, quitar"
          danger
          pending={busy}
          error={removeError}
          onCancel={() => setRemoving(null)}
          onConfirm={() =>
            start(async () => {
              const r = await deleteBoard(qrId, removing.id);
              if (r.ok) setRemoving(null);
              else setRemoveError(r.error);
            })
          }
        >
          <p>Deja de aparecer en la lista y ya no se le pueden asignar trabajos.</p>
          <p>Sus trabajos y avisos anteriores se conservan con el serial guardado.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function BoardFields({ board }: { board?: Board }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="field">
        <span>Serial *</span>
        <input name="serial" required maxLength={60} defaultValue={board?.serial} autoCapitalize="characters" placeholder="Ej: TC-001" />
      </label>
      <label className="field">
        <span>Nombre</span>
        <input name="name" maxLength={120} defaultValue={board?.name ?? ""} placeholder="Ej: Tablero telecomunicaciones piso 3" />
      </label>
      <label className="field">
        <span>Ubicación</span>
        <input name="location" maxLength={160} defaultValue={board?.location ?? ""} placeholder="Ej: Sala eléctrica, piso 3" />
      </label>
      <label className="field">
        <span>Observación</span>
        <input name="notes" maxLength={1000} defaultValue={board?.notes ?? ""} />
      </label>
    </div>
  );
}

function AddForm({ qrId, onDone }: { qrId: string; onDone: () => void }) {
  const [result, action, pending] = useActionState(addBoard.bind(null, qrId), null);
  return (
    <form
      key={result?.ok ? result.message : "form"}
      action={action}
      className="card flex flex-col gap-3 p-5"
    >
      <h2 className="font-semibold">Agregar tablero</h2>
      <BoardFields />
      {result && <p className={`text-sm ${result.ok ? "text-ok" : "text-danger"}`}>{result.ok ? `${result.message} ✓` : result.error}</p>}
      <div className="flex gap-2">
        <button className="btn btn-primary" disabled={pending}>
          {pending ? "Guardando…" : "Agregar"}
        </button>
        <button type="button" className="btn" onClick={onDone}>
          Cerrar
        </button>
      </div>
    </form>
  );
}

function EditForm({ qrId, board, onDone }: { qrId: string; board: Board; onDone: () => void }) {
  const [result, action, pending] = useActionState(async (prev: Awaited<ReturnType<typeof updateBoard>> | null, fd: FormData) => {
    const r = await updateBoard(qrId, board.id, prev, fd);
    if (r.ok) onDone();
    return r;
  }, null);
  return (
    <form action={action} className="flex flex-col gap-3">
      <BoardFields board={board} />
      {result && !result.ok && <p className="text-sm text-danger">{result.error}</p>}
      <div className="flex gap-2">
        <button className="btn btn-primary" disabled={pending}>
          {pending ? "Guardando…" : "Guardar"}
        </button>
        <button type="button" className="btn" onClick={onDone}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

/** Carga masiva: plantilla, archivo, vista previa (nuevos / se actualizan / con error) y confirmación. */
function ImportPanel({ qrId, existing, limit, onClose }: { qrId: string; existing: Board[]; limit: number | null; onClose: () => void }) {
  const [parsed, setParsed] = useState<ParsedBoards | null>(null);
  const [fileName, setFileName] = useState("");
  const [ask, setAsk] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [pending, start] = useTransition();
  const known = useMemo(() => new Set(existing.map((b) => normSerial(b.serial))), [existing]);

  async function pick(file: File | undefined) {
    if (!file) return;
    setResult(null);
    setFileName(file.name);
    setParsed(await readBoardsFile(file));
  }

  const rows = parsed?.rows ?? [];
  const updates = rows.filter((r) => known.has(r.serial)).length;
  const creates = rows.length - updates;
  const tooMany = limit !== null && existing.length + creates > limit;

  if (result?.ok) {
    return (
      <div className="card flex flex-col items-start gap-3 p-5">
        <p className="font-semibold text-ok">
          Importación lista ✓ — {result.created} tableros nuevos{result.updated ? ` y ${result.updated} actualizados` : ""}.
        </p>
        <button type="button" className="btn" onClick={onClose}>
          Cerrar
        </button>
      </div>
    );
  }

  return (
    <section className="card flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Importar tableros desde CSV o Excel</h2>
          <p className="text-sm text-muted">
            Columnas: nombre, <strong>serial</strong> (obligatorio), ubicacion y observacion. Ábrela en Excel, completa una
            fila por tablero y súbela como Excel (.xlsx) o CSV. Si un serial ya existe en este QR, se actualizan sus datos.
          </p>
        </div>
        { }
        <a href="/admin/tableros/plantilla" download className="btn shrink-0">
          <Download size={16} /> Plantilla CSV
        </a>
      </div>

      <label className="btn cursor-pointer self-start">
        <FileUp size={16} /> {fileName ? "Elegir otro archivo" : "Elegir archivo CSV o Excel"}
        <input
          type="file"
          accept={BOARDS_FILE_ACCEPT}
          className="hidden"
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      {fileName && <p className="text-sm text-muted">Archivo: {fileName}</p>}

      {parsed && (
        <>
          <div className="flex flex-wrap gap-2 text-sm">
            <span className="rounded-full bg-green-50 px-3 py-1 text-ok">{creates} nuevos</span>
            <span className="rounded-full bg-brand/10 px-3 py-1 text-brand">{updates} se actualizan</span>
            {parsed.errors.length > 0 && (
              <span className="rounded-full bg-red-50 px-3 py-1 text-danger">{parsed.errors.length} con error (no se importan)</span>
            )}
          </div>
          {parsed.errors.length > 0 && (
            <ul className="max-h-32 overflow-y-auto rounded-lg bg-red-50 p-3 text-sm text-danger">
              {parsed.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
          {tooMany && (
            <p className="rounded-lg bg-warn-bg p-3 text-sm text-warn-fg">
              Tu plan permite {limit} tableros por QR; este QR quedaría con {existing.length + creates}.{" "}
              <Link href="/admin/cuenta" className="underline">
                Amplía el plan
              </Link>{" "}
              o quita filas.
            </p>
          )}
          {rows.length > 0 && (
            <div className="max-h-72 overflow-auto rounded-lg border border-line">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-bg text-xs text-muted">
                  <tr>
                    <th className="p-2">Serial</th>
                    <th className="p-2">Nombre</th>
                    <th className="p-2">Ubicación</th>
                    <th className="p-2">Observación</th>
                    <th className="p-2"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((r) => (
                    <tr key={r.serial}>
                      <td className="p-2 font-mono">{r.serial}</td>
                      <td className="p-2">{r.name ?? ""}</td>
                      <td className="p-2">{r.location ?? ""}</td>
                      <td className="p-2 text-muted">{r.notes ?? ""}</td>
                      <td className="p-2 text-xs">
                        {known.has(r.serial) ? <span className="text-brand">actualiza</span> : <span className="text-ok">nuevo</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {result && !result.ok && <p className="text-sm text-danger">{result.error}</p>}
      <div className="flex gap-2">
        <button type="button" className="btn btn-primary" disabled={!rows.length || tooMany || pending} onClick={() => setAsk(true)}>
          {pending ? "Importando…" : `Importar ${rows.length} tableros`}
        </button>
        <button type="button" className="btn" onClick={onClose}>
          Cerrar
        </button>
      </div>

      {ask && (
        <ConfirmDialog
          title={`¿Importar ${rows.length} tableros?`}
          confirmLabel="Sí, importar"
          pending={pending}
          onCancel={() => setAsk(false)}
          onConfirm={() =>
            start(async () => {
              setResult(await importBoards(qrId, rows));
              setAsk(false);
            })
          }
        >
          <p>
            Se agregan <strong className="text-fg">{creates} tableros nuevos</strong>
            {updates ? (
              <>
                {" "}y se actualizan <strong className="text-fg">{updates}</strong>
              </>
            ) : null}{" "}
            a este QR. Todos usan el mismo plano y el mismo QR impreso.
          </p>
        </ConfirmDialog>
      )}
    </section>
  );
}
