"use server";

import { revalidatePath } from "next/cache";
import { requireAccount } from "@/lib/account";
import { isAreaKind } from "@/lib/structure";
import { createAdminClient } from "@/lib/supabase/admin";

export type StructureResult = { ok: true } | { ok: false; error: string };

const UUID_RE = /^[0-9a-f-]{36}$/i;
const name = (v: FormDataEntryValue | null) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, 80);

async function editable() {
  const ctx = await requireAccount();
  if (ctx.account.is_superadmin) return { error: "La cuenta de administración no tiene estructura" } as const;
  if (!ctx.account.editable) return { error: "Tu cuenta está en solo lectura por un pago pendiente." } as const;
  return ctx;
}

function dbError(e: { code?: string; message: string }, what: string): StructureResult {
  if (e.code === "23505") return { ok: false, error: `Ya existe ${what} con ese nombre` };
  if (e.code === "23503") return { ok: false, error: "No se puede borrar: todavía tiene contenido dentro" };
  return { ok: false, error: e.message };
}

function refresh() {
  revalidatePath("/admin/estructura");
  revalidatePath("/admin");
}

export async function createOperation(_prev: StructureResult | null, fd: FormData): Promise<StructureResult> {
  const c = await editable();
  if ("error" in c) return { ok: false, error: c.error! };
  const n = name(fd.get("name"));
  if (!n) return { ok: false, error: "Escribe el nombre de la operación" };
  const { error } = await createAdminClient().from("operations").insert({ owner_id: c.user.id, name: n });
  if (error) return dbError(error, "una operación");
  refresh();
  return { ok: true };
}

export async function renameOperation(id: string, _prev: StructureResult | null, fd: FormData): Promise<StructureResult> {
  const c = await editable();
  if ("error" in c) return { ok: false, error: c.error! };
  const n = name(fd.get("name"));
  if (!UUID_RE.test(id) || !n) return { ok: false, error: "Falta el nombre" };
  const { data, error } = await createAdminClient()
    .from("operations")
    .update({ name: n })
    .eq("id", id)
    .eq("owner_id", c.user.id)
    .select("id");
  if (error) return dbError(error, "una operación");
  if (!data?.length) return { ok: false, error: "Operación no encontrada" };
  refresh();
  return { ok: true };
}

/** Solo si no tiene áreas. */
export async function deleteOperation(id: string): Promise<StructureResult> {
  const c = await editable();
  if ("error" in c) return { ok: false, error: c.error! };
  if (!UUID_RE.test(id)) return { ok: false, error: "Operación inválida" };
  const { count } = await c.supabase.from("areas").select("id", { count: "exact", head: true }).eq("operation_id", id);
  if (count) return { ok: false, error: "Primero quita sus sitios" };
  const { error } = await createAdminClient().from("operations").delete().eq("id", id).eq("owner_id", c.user.id);
  if (error) return dbError(error, "una operación");
  refresh();
  return { ok: true };
}

function areaFields(fd: FormData) {
  const kind = fd.get("kind");
  return { name: name(fd.get("name")), kind: isAreaKind(kind) ? kind : "otra" };
}

/** Sitio de una operación (parentId nulo) o sector dentro de un sitio. */
export async function createArea(
  operationId: string,
  parentId: string | null,
  _prev: StructureResult | null,
  fd: FormData,
): Promise<StructureResult> {
  const c = await editable();
  if ("error" in c) return { ok: false, error: c.error! };
  const f = areaFields(fd);
  if (!f.name) return { ok: false, error: "Escribe el nombre" };
  // La operación (y el sitio) tienen que ser de esta cuenta (RLS).
  const { data: op } = UUID_RE.test(operationId)
    ? await c.supabase.from("operations").select("id").eq("id", operationId).maybeSingle()
    : { data: null };
  if (!op) return { ok: false, error: "Operación no encontrada" };
  if (parentId) {
    const { data: site } = UUID_RE.test(parentId)
      ? await c.supabase.from("areas").select("id").eq("id", parentId).eq("operation_id", operationId).is("parent_id", null).maybeSingle()
      : { data: null };
    if (!site) return { ok: false, error: "Sitio no encontrado" };
  }
  const { error } = await createAdminClient()
    .from("areas")
    .insert({ ...f, owner_id: c.user.id, operation_id: operationId, parent_id: parentId });
  if (error) return dbError(error, parentId ? "un sector en este sitio" : "un sitio en esta operación");
  refresh();
  return { ok: true };
}

export async function updateArea(id: string, _prev: StructureResult | null, fd: FormData): Promise<StructureResult> {
  const c = await editable();
  if ("error" in c) return { ok: false, error: c.error! };
  const f = areaFields(fd);
  if (!UUID_RE.test(id) || !f.name) return { ok: false, error: "Falta el nombre" };
  const { data, error } = await createAdminClient().from("areas").update(f).eq("id", id).eq("owner_id", c.user.id).select("id");
  if (error) return dbError(error, "uno");
  if (!data?.length) return { ok: false, error: "No encontrado" };
  refresh();
  return { ok: true };
}

/** Solo si no tiene sectores ni QR. */
export async function deleteArea(id: string): Promise<StructureResult> {
  const c = await editable();
  if ("error" in c) return { ok: false, error: c.error! };
  if (!UUID_RE.test(id)) return { ok: false, error: "Inválido" };
  const [{ count: sectors }, { count }] = await Promise.all([
    c.supabase.from("areas").select("id", { count: "exact", head: true }).eq("parent_id", id),
    c.supabase.from("qr_codes").select("id", { count: "exact", head: true }).eq("area_id", id),
  ]);
  if (sectors) return { ok: false, error: "Primero quita sus sectores" };
  if (count) return { ok: false, error: "Primero mueve sus QR a otro lugar" };
  const { error } = await createAdminClient().from("areas").delete().eq("id", id).eq("owner_id", c.user.id);
  if (error) return dbError(error, "algo");
  refresh();
  return { ok: true };
}
