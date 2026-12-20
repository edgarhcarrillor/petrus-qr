import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { BOARDS_MAX_ROWS, normSerial, type BoardRow } from "@/lib/boards-csv";
import { boardsUnlimited } from "@/lib/boards";
import { createAdminClient } from "@/lib/supabase/admin";

export type ImportResult = { ok: true; created: number; updated: number } | { ok: false; error: string };

const cut = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function boardsLimitError(perQr: number, total: number) {
  return `Este QR quedaría con ${total} tableros y tu plan permite ${perQr} por QR. Amplía el plan en «Mi cuenta» o quita tableros.`;
}

/**
 * Guarda los tableros de un QR que ya se comprobó que es del usuario. Los datos
 * vienen del navegador, así que se validan otra vez. Serial existente en ese QR
 * = se actualiza; si no, se crea. No deja pasar del límite de tableros por QR.
 */
export async function saveBoards(
  supabase: SupabaseClient,
  ownerId: string,
  perQr: number,
  qrId: string,
  input: unknown,
): Promise<ImportResult> {
  if (!Array.isArray(input) || !input.length) return { ok: false, error: "No hay tableros para importar" };
  if (input.length > BOARDS_MAX_ROWS) return { ok: false, error: `Máximo ${BOARDS_MAX_ROWS} tableros por archivo` };

  const seen = new Set<string>();
  const rows: BoardRow[] = (input as Partial<BoardRow>[])
    .map((r) => ({
      serial: normSerial(r?.serial),
      name: cut(r?.name, 120) || null,
      location: cut(r?.location, 160) || null,
      notes: cut(r?.notes, 1000) || null,
    }))
    .filter((r) => r.serial && !seen.has(r.serial) && seen.add(r.serial));
  if (!rows.length) return { ok: false, error: "No hay tableros con serial para importar" };

  const { data: existing, error: exErr } = await supabase.from("boards").select("id, serial").eq("qr_id", qrId);
  if (exErr) return { ok: false, error: exErr.message };
  const bySerial = new Map((existing ?? []).map((b) => [String(b.serial).toUpperCase(), b.id as string]));

  const toUpdate = rows.filter((r) => bySerial.has(r.serial));
  const toCreate = rows.filter((r) => !bySerial.has(r.serial));
  const total = (existing?.length ?? 0) + toCreate.length;
  if (!boardsUnlimited(perQr) && total > perQr) return { ok: false, error: boardsLimitError(perQr, total) };

  const db = createAdminClient();
  for (const r of toUpdate) {
    const { error } = await db
      .from("boards")
      .update({ name: r.name, location: r.location, notes: r.notes })
      .eq("id", bySerial.get(r.serial)!)
      .eq("owner_id", ownerId);
    if (error) return { ok: false, error: error.message };
  }
  for (let i = 0; i < toCreate.length; i += 200) {
    const { error } = await db
      .from("boards")
      .insert(toCreate.slice(i, i + 200).map((r) => ({ ...r, owner_id: ownerId, qr_id: qrId })));
    if (error) {
      return { ok: false, error: error.code === "23505" ? "Hay un serial que ya existe en este QR. Recarga e intenta de nuevo." : error.message };
    }
  }
  return { ok: true, created: toCreate.length, updated: toUpdate.length };
}
