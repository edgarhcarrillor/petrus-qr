"use client";

import { useEffect, useRef, useState } from "react";
import { Download, FileUp, X } from "lucide-react";
import type { ParsedBoards } from "@/lib/boards-csv";
import { BOARDS_FILE_ACCEPT, readBoardsFile } from "@/lib/boards-file";

/**
 * Tableros del QR que se está creando, desde un CSV o Excel. Se leen aquí (vista
 * previa) y viajan como JSON en el campo «boards»; el servidor los valida otra vez.
 */
export function BoardsFileField({ limit }: { limit: number | null }) {
  const input = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<ParsedBoards | null>(null);
  const [fileName, setFileName] = useState("");

  const rows = parsed?.rows ?? [];
  const tooMany = limit !== null && rows.length > limit;
  const problem = !parsed
    ? ""
    : !rows.length
      ? "El archivo no tiene tableros válidos. Corrígelo o quítalo."
      : tooMany
        ? `Tu plan permite ${limit} tableros por QR y el archivo trae ${rows.length}.`
        : "";

  // Bloquea el envío del formulario mientras el archivo tenga un problema.
  useEffect(() => {
    input.current?.setCustomValidity(problem);
  }, [problem]);

  async function pick(file: File | undefined) {
    if (!file) return clear();
    setFileName(file.name);
    setParsed(await readBoardsFile(file));
  }

  function clear() {
    if (input.current) input.current.value = "";
    setParsed(null);
    setFileName("");
  }

  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-4">
      <legend className="px-1 text-sm font-medium">
        Tableros de este QR <span className="font-normal text-muted">(opcional)</span>
      </legend>
      <p className="text-sm text-muted">
        Sube un CSV o Excel con una fila por tablero: nombre, <strong>serial</strong> (obligatorio), ubicacion y
        observacion. Todos comparten este QR; los avisos y trabajos quedan ligados a cada serial. También puedes
        cargarlos después.
      </p>
      <div className="flex flex-wrap gap-2">
        <label className="btn cursor-pointer">
          <FileUp size={16} /> {fileName ? "Elegir otro archivo" : "Elegir CSV o Excel"}
          {/* Sin name: el archivo no se envía, solo las filas leídas. */}
          <input ref={input} type="file" accept={BOARDS_FILE_ACCEPT} className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
        </label>
        <a href="/admin/tableros/plantilla" download className="btn">
          <Download size={16} /> Plantilla
        </a>
        {fileName && (
          <button type="button" className="btn" onClick={clear}>
            <X size={16} /> Quitar
          </button>
        )}
      </div>

      {parsed && (
        <>
          <p className="text-sm">
            <span className="text-muted">{fileName}: </span>
            <strong className="text-ok">{rows.length} tableros</strong>
            {parsed.errors.length > 0 && <span className="text-danger"> · {parsed.errors.length} filas con error (no se importan)</span>}
          </p>
          {parsed.errors.length > 0 && (
            <ul className="max-h-28 overflow-y-auto rounded-lg bg-red-50 p-3 text-sm text-danger">
              {parsed.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
          {rows.length > 0 && (
            <div className="max-h-56 overflow-auto rounded-lg border border-line">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-bg text-xs text-muted">
                  <tr>
                    <th className="p-2">Serial</th>
                    <th className="p-2">Nombre</th>
                    <th className="p-2">Ubicación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((r) => (
                    <tr key={r.serial}>
                      <td className="p-2 font-mono">{r.serial}</td>
                      <td className="p-2">{r.name ?? ""}</td>
                      <td className="p-2">{r.location ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {problem && <p className="rounded-lg bg-warn-bg p-3 text-sm text-warn-fg">{problem}</p>}
        </>
      )}
      {!problem && rows.length > 0 && <input type="hidden" name="boards" value={JSON.stringify(rows)} />}
    </fieldset>
  );
}
