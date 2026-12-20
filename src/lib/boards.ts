/** Tableros físicos dentro de un QR (tipo de tablero). Sirve en cliente y servidor. */

export type Board = {
  id: string;
  owner_id: string;
  qr_id: string;
  serial: string;
  name: string | null;
  location: string | null;
  notes: string | null;
  created_at: string;
};

/** 10 000 o más tableros por QR = sin límite. */
export const UNLIMITED_BOARDS = 10000;

export const boardsUnlimited = (perQr: number) => perQr >= UNLIMITED_BOARDS;

/** «Hasta 40 tableros por QR» / «Tableros sin límite». */
export const boardsLabel = (perQr: number) =>
  boardsUnlimited(perQr) ? "Tableros sin límite por QR" : `Hasta ${perQr} tableros por QR`;

/** Opciones habituales del plan (el superadmin puede escribir otro número). */
export const BOARD_PLAN_SIZES = [10, 20, 40, 50, 100, 200];

/** «TC-001 · Sala eléctrica» */
export const boardLabel = (b: { serial: string; name?: string | null; location?: string | null }) =>
  [b.serial, b.name, b.location].filter(Boolean).join(" · ");
