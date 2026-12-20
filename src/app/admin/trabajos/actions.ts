"use server";

import { revalidatePath } from "next/cache";
import { requireAccount } from "@/lib/account";
import { isHoursMode, isJobLevel } from "@/lib/jobs";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { ok: true; message: string } | { ok: false; error: string };

/**
 * Crea un trabajo por cada tablero físico elegido (de uno o varios QR), con el nivel, la lista de
 * tareas (editable) y el horario con que se cuenta el tiempo.
 */
export async function createJobs(_prev: Result | null, fd: FormData): Promise<Result> {
  const { supabase, user, account } = await requireAccount();
  if (!account.feat_jobs) return { ok: false, error: "Tu paquete no incluye trabajos de mantenimiento" };
  if (!account.editable) return { ok: false, error: "Tu cuenta está en solo lectura por un pago pendiente." };

  const ids = [...new Set(fd.getAll("board_id").map(String).filter((v) => /^[0-9a-f-]{36}$/i.test(v)))];
  const level = fd.get("level");
  const hoursMode = fd.get("hours_mode");
  const instructions = String(fd.get("instructions") ?? "").trim().slice(0, 2000) || null;
  const tasks = String(fd.get("tasks") ?? "")
    .split(/\r?\n/)
    .map((t) => t.replace(/^[-•*\s]+/, "").trim().slice(0, 200))
    .filter(Boolean)
    .slice(0, 40);

  if (!ids.length) return { ok: false, error: "Elige al menos un tablero" };
  if (ids.length > 2000) return { ok: false, error: "Máximo 2000 tableros por vez" };
  if (!isJobLevel(level)) return { ok: false, error: "Elige el nivel de mantenimiento" };
  if (!isHoursMode(hoursMode)) return { ok: false, error: "Elige el horario" };
  if (!tasks.length) return { ok: false, error: "La lista de tareas está vacía" };

  // RLS: solo trae los tableros (y QR) de esta cuenta.
  const boards: { id: string; qr_id: string; serial: string; location: string | null }[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase.from("boards").select("id, qr_id, serial, location").in("id", ids.slice(i, i + 200));
    if (error) return { ok: false, error: error.message };
    boards.push(...(data ?? []));
  }
  if (!boards.length) return { ok: false, error: "No se encontraron los tableros" };
  const { data: qrs } = await supabase.from("qr_codes").select("id, title").in("id", [...new Set(boards.map((b) => b.qr_id))]);
  const titles = new Map((qrs ?? []).map((q) => [q.id, q.title]));

  const rows = boards.map((b) => ({
    owner_id: user.id,
    qr_id: b.qr_id,
    board_id: b.id,
    qr_title: titles.get(b.qr_id) ?? null,
    board_serial: b.serial,
    board_location: b.location,
    level,
    instructions,
    checklist: tasks,
    hours_mode: hoursMode,
    created_by: user.email ?? null,
  }));
  const db = createAdminClient();
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await db.from("work_orders").insert(rows.slice(i, i + 500));
    if (error) return { ok: false, error: error.message };
  }
  revalidatePath("/admin/trabajos");
  return { ok: true, message: rows.length === 1 ? "Trabajo publicado" : `${rows.length} trabajos publicados` };
}

/** Cancela un trabajo pendiente (deja de verse en el QR). */
export async function cancelJob(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { user, account } = await requireAccount();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, error: "Trabajo inválido" };
  if (!account.editable) return { ok: false, error: "Tu cuenta está en solo lectura por un pago pendiente." };
  const { data, error } = await createAdminClient()
    .from("work_orders")
    .update({ status: "cancelado", closed_at: new Date().toISOString() })
    .eq("id", id)
    .eq("owner_id", user.id)
    .eq("status", "pendiente")
    .select("id");
  if (error) return { ok: false, error: error.message };
  if (!data?.length) return { ok: false, error: "El trabajo ya no está pendiente" };
  revalidatePath("/admin/trabajos");
  revalidatePath(`/admin/trabajos/${id}`);
  return { ok: true };
}
