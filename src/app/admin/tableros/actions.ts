"use server";

import { revalidatePath } from "next/cache";
import { requireAccount } from "@/lib/account";
import { normSerial, type BoardRow } from "@/lib/boards-csv";
import { boardsLimitError, saveBoards, type ImportResult } from "@/lib/boards-import";
import { boardsUnlimited } from "@/lib/boards";
import { createAdminClient } from "@/lib/supabase/admin";

export type BoardResult = { ok: true; message: string } | { ok: false; error: string };
export type { ImportResult };

const UUID_RE = /^[0-9a-f-]{36}$/i;
const cut = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Cuenta que puede editar + el QR (RLS: solo si es suyo). */
async function editableQr(qrId: string) {
  const { supabase, user, account } = await requireAccount();
  if (account.is_superadmin) return { error: "La cuenta de administración no tiene tableros" } as const;
  if (!account.editable) return { error: "Tu cuenta está en solo lectura por un pago pendiente." } as const;
  if (!UUID_RE.test(qrId)) return { error: "QR inválido" } as const;
  const { data: qr } = await supabase.from("qr_codes").select("id, title").eq("id", qrId).maybeSingle();
  if (!qr) return { error: "QR no encontrado" } as const;
  return { supabase, user, account, qr } as const;
}

function refresh(qrId: string) {
  revalidatePath(`/admin/qr/${qrId}`);
  revalidatePath(`/admin/qr/${qrId}/tableros`);
  revalidatePath("/admin/trabajos/nuevo");
}

/** Importa los tableros de un QR (leídos del CSV o Excel en el navegador). */
export async function importBoards(qrId: string, input: BoardRow[]): Promise<ImportResult> {
  const c = await editableQr(qrId);
  if ("error" in c) return { ok: false, error: c.error! };
  const r = await saveBoards(c.supabase, c.user.id, c.account.boards_per_qr, qrId, input);
  if (r.ok) refresh(qrId);
  return r;
}

function fields(fd: FormData) {
  return {
    serial: normSerial(fd.get("serial")),
    name: cut(fd.get("name"), 120) || null,
    location: cut(fd.get("location"), 160) || null,
    notes: cut(fd.get("notes"), 1000) || null,
  };
}

/** Agrega un tablero a mano. */
export async function addBoard(qrId: string, _prev: BoardResult | null, fd: FormData): Promise<BoardResult> {
  const c = await editableQr(qrId);
  if ("error" in c) return { ok: false, error: c.error! };
  const f = fields(fd);
  if (!f.serial) return { ok: false, error: "Falta el serial del tablero" };

  const { count } = await c.supabase.from("boards").select("id", { count: "exact", head: true }).eq("qr_id", qrId);
  const perQr = c.account.boards_per_qr;
  if (!boardsUnlimited(perQr) && (count ?? 0) + 1 > perQr) return { ok: false, error: boardsLimitError(perQr, (count ?? 0) + 1) };

  const { error } = await createAdminClient().from("boards").insert({ ...f, owner_id: c.user.id, qr_id: qrId });
  if (error) return { ok: false, error: error.code === "23505" ? `El serial ${f.serial} ya existe en este QR` : error.message };
  refresh(qrId);
  return { ok: true, message: `Tablero ${f.serial} agregado` };
}

/** Edita serial, nombre, ubicación u observación de un tablero. */
export async function updateBoard(qrId: string, boardId: string, _prev: BoardResult | null, fd: FormData): Promise<BoardResult> {
  const c = await editableQr(qrId);
  if ("error" in c) return { ok: false, error: c.error! };
  if (!UUID_RE.test(boardId)) return { ok: false, error: "Tablero inválido" };
  const f = fields(fd);
  if (!f.serial) return { ok: false, error: "Falta el serial del tablero" };
  const { data, error } = await createAdminClient()
    .from("boards")
    .update(f)
    .eq("id", boardId)
    .eq("qr_id", qrId)
    .eq("owner_id", c.user.id)
    .select("id");
  if (error) return { ok: false, error: error.code === "23505" ? `El serial ${f.serial} ya existe en este QR` : error.message };
  if (!data?.length) return { ok: false, error: "Tablero no encontrado" };
  refresh(qrId);
  return { ok: true, message: "Guardado" };
}

/** Quita un tablero. Sus trabajos y avisos se conservan (con el serial guardado). */
export async function deleteBoard(qrId: string, boardId: string): Promise<BoardResult> {
  const c = await editableQr(qrId);
  if ("error" in c) return { ok: false, error: c.error! };
  if (!UUID_RE.test(boardId)) return { ok: false, error: "Tablero inválido" };
  const { error } = await createAdminClient().from("boards").delete().eq("id", boardId).eq("qr_id", qrId).eq("owner_id", c.user.id);
  if (error) return { ok: false, error: error.message };
  refresh(qrId);
  return { ok: true, message: "Tablero quitado" };
}
