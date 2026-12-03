"use server";

import { revalidatePath } from "next/cache";
import { friendlyDbError, requireAccount } from "@/lib/account";
import { BOARDS_MAX_ROWS, type BoardRow } from "@/lib/boards-csv";
import { newSlug } from "@/lib/slug";

export type ImportResult = { ok: true; created: number; updated: number } | { ok: false; error: string };

const cut = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/**
 * Importa tableros (ya leídos del CSV en el navegador; aquí se validan otra
 * vez). Si el serial ya existe en la cuenta, actualiza ese tablero; si no,
 * crea un QR nuevo. No deja pasar del límite de planos del paquete.
 */
export async function importBoards(input: BoardRow[]): Promise<ImportResult> {
  const { supabase, user, account } = await requireAccount();
  if (account.is_superadmin) return { ok: false, error: "La cuenta de administración no tiene tableros" };
  if (!account.editable) return { ok: false, error: "Tu cuenta está en solo lectura por un pago pendiente." };
  if (!Array.isArray(input) || !input.length) return { ok: false, error: "No hay tableros para importar" };
  if (input.length > BOARDS_MAX_ROWS) return { ok: false, error: `Máximo ${BOARDS_MAX_ROWS} tableros por archivo` };

  const rows = input
    .map((r) => ({
      title: cut(r?.title, 120),
      serial: cut(r?.serial, 60).toUpperCase() || null,
      location: cut(r?.location, 160) || null,
      notes: cut(r?.notes, 1000) || null,
    }))
    .filter((r) => r.title);

  // Tableros que ya existen (por serial) en esta cuenta.
  const { data: existing, error: exErr } = await supabase.from("qr_codes").select("id, board_serial");
  if (exErr) return { ok: false, error: exErr.message };
  const bySerial = new Map((existing ?? []).filter((q) => q.board_serial).map((q) => [q.board_serial!.toUpperCase(), q.id]));

  const toUpdate = rows.filter((r) => r.serial && bySerial.has(r.serial));
  const toCreate = rows.filter((r) => !r.serial || !bySerial.has(r.serial));

  const free = account.max_qr - (existing?.length ?? 0);
  if (toCreate.length > free) {
    return {
      ok: false,
      error: `El archivo crearía ${toCreate.length} tableros nuevos y tu paquete tiene ${Math.max(0, free)} libres. Amplía el paquete en «Mi cuenta» o importa menos filas.`,
    };
  }

  for (const r of toUpdate) {
    const { error } = await supabase
      .from("qr_codes")
      .update({ title: r.title, board_location: r.location, description: r.notes })
      .eq("id", bySerial.get(r.serial!)!);
    if (error) return { ok: false, error: friendlyDbError(error) };
  }

  // Crea en tandas; reintenta si choca un código (slug) por azar.
  for (let i = 0; i < toCreate.length; i += 100) {
    const chunk = toCreate.slice(i, i + 100);
    let done = false;
    for (let attempt = 0; attempt < 3 && !done; attempt++) {
      const { error } = await supabase.from("qr_codes").insert(
        chunk.map((r) => ({
          owner_id: user.id,
          slug: newSlug(),
          title: r.title,
          board_serial: r.serial,
          board_location: r.location,
          description: r.notes,
        })),
      );
      if (!error) done = true;
      else if (error.code !== "23505") return { ok: false, error: friendlyDbError(error) };
    }
    if (!done) return { ok: false, error: "No se pudieron generar códigos únicos. Intenta de nuevo." };
  }

  revalidatePath("/admin");
  return { ok: true, created: toCreate.length, updated: toUpdate.length };
}
