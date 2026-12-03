"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Download, FileUp } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { parseBoardsCsv, type ParsedBoards } from "@/lib/boards-csv";
import { importBoards, type ImportResult } from "../actions";

/**
 * Carga masiva: descargar la plantilla, elegir el CSV, revisar la vista previa
 * (qué se crea, qué se actualiza, qué filas tienen error) y confirmar.
 */
export function ImportForm({ existingSerials, free }: { existingSerials: string[]; free: number | null }) {
  const [parsed, setParsed] = useState<ParsedBoards | null>(null);
  const [fileName, setFileName] = useState("");
  const [ask, setAsk] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [pending, start] = useTransition();
  const known = new Set(existingSerials);

  async function pick(file: File | undefined) {
    if (!file) return;
    setResult(null);
    setFileName(file.name);
    setParsed(parseBoardsCsv(await file.text()));
  }

  const rows = parsed?.rows ?? [];
  const updates = rows.filter((r) => r.serial && known.has(r.serial)).length;
  const creates = rows.length - updates;
  const tooMany = free !== null && creates > free;

  if (result?.ok) {
    return (
      <div className="card flex flex-col items-start gap-3 p-6">
        <p className="text-lg font-semibold text-ok">Importación lista ✓</p>
        <p className="text-sm">
          {result.created} tableros creados{result.updated ? ` y ${result.updated} actualizados` : ""}. Cada uno ya tiene su QR
          para imprimir.
        </p>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin" className="btn">
            Ver mis QR
          </Link>
          <Link href="/admin/trabajos/nuevo" className="btn btn-primary">
            Crear un trabajo para estos tableros
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <section className="card flex flex-col gap-3 p-5">
        <h2 className="font-semibold">1. Descarga la plantilla</h2>
        <p className="text-sm text-muted">
          Columnas: <strong>nombre</strong> (obligatorio), <strong>serial</strong>, <strong>ubicacion</strong> y{" "}
          <strong>observacion</strong>. Ábrela en Excel, completa una fila por tablero y guárdala como CSV.
        </p>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- descarga de archivo */}
        <a href="/admin/tableros/plantilla" download className="btn self-start">
          <Download size={16} /> Descargar plantilla CSV
        </a>
      </section>

      <section className="card flex flex-col gap-3 p-5">
        <h2 className="font-semibold">2. Sube tu archivo</h2>
        <p className="text-sm text-muted">
          Si un serial ya existe en tu cuenta, se actualizan su nombre, ubicación y observación (no se duplica).
        </p>
        <label className="btn cursor-pointer self-start">
          <FileUp size={16} /> {fileName ? "Elegir otro archivo" : "Elegir archivo CSV"}
          <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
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
                Tu paquete tiene {free} planos libres y el archivo crearía {creates}.{" "}
                <Link href="/admin/cuenta" className="underline">
                  Amplía el paquete
                </Link>{" "}
                o quita filas.
              </p>
            )}
            {rows.length > 0 && (
              <div className="max-h-80 overflow-auto rounded-lg border border-line">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-bg text-xs text-muted">
                    <tr>
                      <th className="p-2">Nombre</th>
                      <th className="p-2">Serial</th>
                      <th className="p-2">Ubicación</th>
                      <th className="p-2">Observación</th>
                      <th className="p-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {rows.map((r, i) => (
                      <tr key={i}>
                        <td className="p-2">{r.title}</td>
                        <td className="p-2 font-mono">{r.serial ?? "—"}</td>
                        <td className="p-2">{r.location ?? ""}</td>
                        <td className="p-2 text-muted">{r.notes ?? ""}</td>
                        <td className="p-2 text-xs">
                          {r.serial && known.has(r.serial) ? <span className="text-brand">actualiza</span> : <span className="text-ok">nuevo</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>

      {result && !result.ok && <p className="text-sm text-danger">{result.error}</p>}
      <button type="button" className="btn btn-primary self-start" disabled={!rows.length || tooMany || pending} onClick={() => setAsk(true)}>
        {pending ? "Importando…" : `Importar ${rows.length} tableros`}
      </button>

      {ask && (
        <ConfirmDialog
          title={`¿Importar ${rows.length} tableros?`}
          confirmLabel="Sí, importar"
          pending={pending}
          onCancel={() => setAsk(false)}
          onConfirm={() =>
            start(async () => {
              const r = await importBoards(rows);
              setResult(r);
              setAsk(false);
            })
          }
        >
          <p>
            Se crean <strong className="text-fg">{creates} QR nuevos</strong>
            {updates ? (
              <>
                {" "}y se actualizan <strong className="text-fg">{updates}</strong> existentes
              </>
            ) : null}
            . Cada QR nuevo ocupa un plano de tu paquete.
          </p>
          <p>Después podrás publicar el plano de cada tablero e imprimir sus QR.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
