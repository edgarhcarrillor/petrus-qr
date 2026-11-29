"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireSuperadmin } from "@/lib/account";
import { addMonths, renewal, todayCL } from "@/lib/billing";
import { createAdminClient } from "@/lib/supabase/admin";

export type CredentialsResult =
  | { ok: true; email: string; password: string; ownerId: string }
  | { ok: false; error: string };
export type SimpleResult = { ok: true; message?: string } | { ok: false; error: string };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f-]{36}$/i;

function text(fd: FormData, name: string, max: number) {
  return String(fd.get(name) ?? "").trim().slice(0, max);
}
function int(fd: FormData, name: string, min: number, max: number): number | null {
  const n = Number(String(fd.get(name) ?? "").replace(/[.\s$]/g, ""));
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}
function date(fd: FormData, name: string): string | null {
  const v = text(fd, name, 10);
  return DATE_RE.test(v) && !Number.isNaN(Date.parse(v)) ? v : null;
}

/** Clave temporal legible (sin 0/O, 1/l/I): xxxx-xxxx-xxxx. */
function tempPassword() {
  const abc = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const part = () => Array.from({ length: 4 }, () => abc[randomInt(abc.length)]).join("");
  return `${part()}-${part()}-${part()}`;
}

function features(fd: FormData) {
  return {
    feat_search: fd.get("feat_search") === "on",
    feat_logo: fd.get("feat_logo") === "on",
    adjust_service: fd.get("adjust_service") === "on",
  };
}

/** Crea el usuario (correo + clave temporal), su cuenta y el primer pago. */
export async function createAccount(_prev: CredentialsResult | null, fd: FormData): Promise<CredentialsResult> {
  await requireSuperadmin();
  const email = text(fd, "email", 200).toLowerCase();
  const company = text(fd, "company", 120);
  const maxQr = int(fd, "max_qr", 1, 10000);
  const start = date(fd, "start") ?? todayCL();
  const months = int(fd, "months", 1, 120);
  const amountRaw = text(fd, "amount", 20);
  const amount = amountRaw ? int(fd, "amount", 0, 2_000_000_000) : null;

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "Correo inválido" };
  if (!company) return { ok: false, error: "Falta el nombre de la empresa" };
  if (!maxQr) return { ok: false, error: "Cantidad de planos inválida" };
  if (!months) return { ok: false, error: "Meses pagados inválidos" };
  if (amountRaw && amount === null) return { ok: false, error: "Monto inválido" };

  const db = createAdminClient();
  const password = tempPassword();
  const { data: created, error: authErr } = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (authErr || !created.user) {
    const dup = /already|registered|exists/i.test(authErr?.message ?? "");
    return { ok: false, error: dup ? "Ya existe un usuario con ese correo" : (authErr?.message ?? "No se pudo crear el usuario") };
  }
  const ownerId = created.user.id;
  const paidUntil = addMonths(start, months);

  const { error: accErr } = await db.from("accounts").insert({
    owner_id: ownerId,
    company,
    contact_email: email,
    max_qr: maxQr,
    ...features(fd),
    paid_until: paidUntil,
    must_change_password: true,
    notes: text(fd, "notes", 2000) || null,
  });
  if (accErr) {
    await db.auth.admin.deleteUser(ownerId); // no dejar un usuario sin cuenta
    return { ok: false, error: accErr.message };
  }
  await db.from("account_payments").insert({
    owner_id: ownerId,
    months,
    period_from: start,
    period_to: paidUntil,
    amount_clp: amount,
    note: "Alta de la cuenta",
  });

  revalidatePath("/admin/cuentas");
  return { ok: true, email, password, ownerId };
}

/** Datos del paquete, funciones y (corrección manual) fecha de vencimiento. */
export async function updateAccount(ownerId: string, _prev: SimpleResult | null, fd: FormData): Promise<SimpleResult> {
  await requireSuperadmin();
  if (!UUID_RE.test(ownerId)) return { ok: false, error: "Cuenta inválida" };
  const company = text(fd, "company", 120);
  const maxQr = int(fd, "max_qr", 1, 10000);
  const paidUntil = date(fd, "paid_until");
  if (!company) return { ok: false, error: "Falta el nombre de la empresa" };
  if (!maxQr) return { ok: false, error: "Cantidad de planos inválida" };
  if (!paidUntil) return { ok: false, error: "Fecha de vencimiento inválida" };

  const { error } = await createAdminClient()
    .from("accounts")
    .update({
      company,
      contact_email: text(fd, "contact_email", 200) || null,
      max_qr: maxQr,
      ...features(fd),
      paid_until: paidUntil,
      notes: text(fd, "notes", 2000) || null,
    })
    .eq("owner_id", ownerId)
    .eq("is_superadmin", false);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin/cuentas");
  revalidatePath(`/admin/cuentas/${ownerId}`);
  return { ok: true, message: "Guardado" };
}

/**
 * Registra un pago. El periodo nuevo parte donde terminó el anterior: si la
 * cuenta llevaba 3 meses caída, esos 3 meses quedan dentro de lo pagado.
 */
export async function registerPayment(ownerId: string, _prev: SimpleResult | null, fd: FormData): Promise<SimpleResult> {
  await requireSuperadmin();
  if (!UUID_RE.test(ownerId)) return { ok: false, error: "Cuenta inválida" };
  const months = int(fd, "months", 1, 120);
  const amountRaw = text(fd, "amount", 20);
  const amount = amountRaw ? int(fd, "amount", 0, 2_000_000_000) : null;
  const paidOn = date(fd, "paid_on") ?? todayCL();
  if (!months) return { ok: false, error: "Meses inválidos" };
  if (amountRaw && amount === null) return { ok: false, error: "Monto inválido" };

  const db = createAdminClient();
  const { data: acc } = await db
    .from("accounts")
    .select("paid_until, is_superadmin")
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (!acc || acc.is_superadmin) return { ok: false, error: "Cuenta no encontrada" };

  const period = renewal(acc.paid_until, months);
  // Si otro pago entró entremedio (doble clic), no se pisa ni se suma dos veces.
  const upd = db.from("accounts").update({ paid_until: period.to }).eq("owner_id", ownerId);
  const { data: changed, error } = await (acc.paid_until ? upd.eq("paid_until", acc.paid_until) : upd.is("paid_until", null)).select("owner_id");
  if (error) return { ok: false, error: error.message };
  if (!changed?.length) return { ok: false, error: "La cuenta cambió mientras registrabas el pago. Recarga y revisa." };

  await db.from("account_payments").insert({
    owner_id: ownerId,
    paid_on: paidOn,
    months,
    period_from: period.from,
    period_to: period.to,
    amount_clp: amount,
    note: text(fd, "note", 500) || null,
  });

  revalidatePath("/admin/cuentas");
  revalidatePath(`/admin/cuentas/${ownerId}`);
  return { ok: true, message: `Pagado hasta el ${period.to}` };
}

/** Genera una clave temporal nueva (el cliente la cambia al entrar). */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- firma de useActionState
export async function resetPassword(ownerId: string, _prev: CredentialsResult | null): Promise<CredentialsResult> {
  await requireSuperadmin();
  if (!UUID_RE.test(ownerId)) return { ok: false, error: "Cuenta inválida" };
  const db = createAdminClient();
  const { data: acc } = await db.from("accounts").select("is_superadmin").eq("owner_id", ownerId).maybeSingle();
  if (!acc || acc.is_superadmin) return { ok: false, error: "Cuenta no encontrada" };

  const password = tempPassword();
  const { data, error } = await db.auth.admin.updateUserById(ownerId, { password });
  if (error || !data.user) return { ok: false, error: error?.message ?? "No se pudo cambiar la clave" };
  await db.from("accounts").update({ must_change_password: true }).eq("owner_id", ownerId);
  revalidatePath(`/admin/cuentas/${ownerId}`);
  return { ok: true, email: data.user.email ?? "", password, ownerId };
}
