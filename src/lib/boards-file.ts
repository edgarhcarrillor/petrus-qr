/** Lee en el navegador un archivo de tableros: CSV o Excel (.xlsx). */

import { parseBoardsCsv, parseBoardsTable, type ParsedBoards } from "./boards-csv";
import { isXlsx, readXlsx } from "./xlsx-read";

export const BOARDS_FILE_ACCEPT =
  ".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export async function readBoardsFile(file: File): Promise<ParsedBoards> {
  if (/\.xls$/i.test(file.name)) {
    return { rows: [], errors: ["Ese es el formato antiguo de Excel (.xls). Ábrelo y usa «Guardar como» → .xlsx o CSV."] };
  }
  try {
    return isXlsx(file) ? parseBoardsTable(await readXlsx(file)) : parseBoardsCsv(await file.text());
  } catch (e) {
    return { rows: [], errors: [e instanceof Error ? e.message : "No se pudo leer el archivo"] };
  }
}
