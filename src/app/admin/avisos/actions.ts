"use server";

import { revalidatePath } from "next/cache";
import { requireAccount } from "@/lib/account";
import { isReportStatus, type ReportStatus } from "@/lib/reports";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { ok: true } | { ok: false; error: string };

/** El aviso debe ser de esta cuenta y la cuenta poder editar. */
async function ownReport(id: string) {
  const { user, account } = await requireAccount();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: "Aviso inválido" } as const;
  if (!account.editable) return { error: "El panel está en solo lectura por un pago pendiente." } as const;
  const db = createAdminClient();
  const { data } = await db.from("field_reports").select("id, status, owner_id").eq("id", id).maybeSingle();
  if (!data || data.owner_id !== user.id) return { error: "Aviso no encontrado" } as const;
  return { db, user, report: data as { id: string; status: ReportStatus; owner_id: string } } as const;
}

/**
 * Cambia el estado de un aviso y lo deja en el historial. Para «Solucionado»
 * son obligatorios qué se hizo (nota) y quién lo solucionó.
 */
export async function setReportStatus(id: string, status: string, note = "", doneBy = ""): Promise<Result> {
  if (!isReportStatus(status)) return { ok: false, error: "Estado inválido" };
  const ctx = await ownReport(id);
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const cleanNote = note.trim().slice(0, 1000);
  const cleanBy = doneBy.trim().slice(0, 120);
  if (status === "solucionado") {
    if (cleanNote.length < 3) return { ok: false, error: "Describe qué se hizo para solucionarlo" };
    if (!cleanBy) return { ok: false, error: "Indica quién lo solucionó" };
  }
  if (status === ctx.report.status && !cleanNote) return { ok: true };

  const { error } = await ctx.db
    .from("field_reports")
    .update({ status, ...(status === "solucionado" ? { owner_note: cleanNote } : {}) })
    .eq("id", id);
  if (error) return { ok: false, error: error.message };

  await ctx.db.from("field_report_events").insert({
    report_id: id,
    owner_id: ctx.user.id,
    status,
    note: cleanNote || null,
    done_by: status === "solucionado" ? cleanBy : null,
    actor_id: ctx.user.id,
    actor_email: ctx.user.email ?? null,
  });
  revalidatePath("/admin/avisos");
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/** Agrega una nota al historial sin cambiar el estado. */
export async function addReportNote(id: string, note: string): Promise<Result> {
  const clean = note.trim().slice(0, 1000);
  if (!clean) return { ok: false, error: "Escribe la nota" };
  const ctx = await ownReport(id);
  if ("error" in ctx) return { ok: false, error: ctx.error! };
  const { error } = await ctx.db.from("field_report_events").insert({
    report_id: id,
    owner_id: ctx.user.id,
    status: ctx.report.status,
    note: clean,
    actor_id: ctx.user.id,
    actor_email: ctx.user.email ?? null,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin/avisos");
  return { ok: true };
}
