/**
 * Carga masiva de tableros de un QR desde CSV o Excel. Sirve en cliente (vista previa)
 * y servidor (validación final).
 *
 * Columnas: nombre, serial (obligatorio), ubicacion, observacion. Acepta «;»
 * o «,» como separador (Excel en español guarda con «;»), comillas y BOM.
 */

export type BoardRow = { serial: string; name: string | null; location: string | null; notes: string | null };

export const BOARDS_MAX_ROWS = 1000;
export const TEMPLATE_HEADER = ["nombre", "serial", "ubicacion", "observacion"];

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const ALIASES: Record<keyof BoardRow, string[]> = {
  name: ["nombre", "tablero", "nombredeltablero", "descripcion", "titulo"],
  serial: ["serial", "serie", "ndeserie", "nserie", "numerodeserie", "nroserie", "codigo", "sn"],
  location: ["ubicacion", "lugar", "sector"],
  notes: ["observacion", "observaciones", "nota", "notas", "comentario"],
};

/** Serial normalizado: sin espacios sobrantes y en mayúsculas. */
export const normSerial = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").toUpperCase().slice(0, 60) : "");

/** Separa el texto CSV en filas y celdas (con comillas y saltos dentro de comillas). */
function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const counts = [";", ",", "\t"].map((d) => [d, firstLine.split(d).length] as const);
  const delim = counts.sort((a, b) => b[1] - a[1])[0][0];

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === delim) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

export type ParsedBoards = { rows: BoardRow[]; errors: string[] };

/** Lee el CSV y valida cada fila. Las filas con error no se importan. */
export function parseBoardsCsv(text: string): ParsedBoards {
  return parseBoardsTable(parseCsv(text));
}

/** Valida una tabla ya leída (de CSV o de Excel): encabezado + una fila por tablero. */
export function parseBoardsTable(table: string[][]): ParsedBoards {
  if (!table.length) return { rows: [], errors: ["El archivo está vacío"] };

  const header = table[0].map(norm);
  const col = Object.fromEntries(
    (Object.keys(ALIASES) as (keyof BoardRow)[]).map((k) => [k, header.findIndex((h) => ALIASES[k].includes(h))]),
  ) as Record<keyof BoardRow, number>;
  if (col.serial < 0) {
    return { rows: [], errors: ["Falta la columna «serial». Usa la plantilla: nombre; serial; ubicacion; observacion"] };
  }

  const rows: BoardRow[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  const body = table.slice(1);
  if (body.length > BOARDS_MAX_ROWS) errors.push(`Máximo ${BOARDS_MAX_ROWS} tableros por archivo; se leen los primeros.`);

  body.slice(0, BOARDS_MAX_ROWS).forEach((r, i) => {
    const line = i + 2; // fila en Excel (1 = encabezado)
    const get = (k: keyof BoardRow, max: number) => (col[k] >= 0 ? (r[col[k]] ?? "").trim().slice(0, max) : "");
    const serial = normSerial(get("serial", 80));
    if (!serial) return errors.push(`Fila ${line}: falta el serial`);
    if (seen.has(serial)) return errors.push(`Fila ${line}: el serial ${serial} está repetido en el archivo`);
    seen.add(serial);
    rows.push({ serial, name: get("name", 120) || null, location: get("location", 160) || null, notes: get("notes", 1000) || null });
  });
  return { rows, errors };
}

/** Contenido de la plantilla para descargar (con dos filas de ejemplo). */
export function templateCsv() {
  const lines = [
    TEMPLATE_HEADER,
    ["Tablero telecomunicaciones piso 3", "TC-001", "Sala de comunicaciones, piso 3", "Alimentado desde TG-01"],
    ["Tablero telecomunicaciones bodega", "TC-002", "Bodega norte", ""],
  ];
  return "﻿" + lines.map((l) => l.map((c) => `"${c.replace(/"/g, '""')}"`).join(";")).join("\r\n") + "\r\n";
}
