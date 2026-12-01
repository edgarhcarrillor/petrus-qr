"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { isReportStatus } from "@/lib/reports";

type Result = { ok: true } | { ok: false; error: string };

/**
 * El dueño cambia el estado o la nota de un aviso. RLS deja tocar solo los
 * suyos, solo esas dos columnas y solo si la cuenta puede editar.
 */
async function update(id: string, patch: { status?: string; owner_note?: string | null }): Promise<Result> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("field_reports").update(patch).eq("id", id).select("id");
  if (error) return { ok: false, error: error.message };
  if (!data?.length) return { ok: false, error: "No se pudo guardar: el panel está en solo lectura o el aviso no existe." };
  revalidatePath("/admin/avisos");
  return { ok: true };
}

export async function setReportStatus(id: string, status: string): Promise<Result> {
  if (!isReportStatus(status)) return { ok: false, error: "Estado inválido" };
  return update(id, { status });
}

export async function saveReportNote(id: string, note: string): Promise<Result> {
  return update(id, { owner_note: note.trim().slice(0, 1000) || null });
}
