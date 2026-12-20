"use server";

import { randomBytes, randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireSuperadmin } from "@/lib/account";
import { addMonths, fechaCorta, renewal, todayCL } from "@/lib/billing";
import { appUrl, emailLayout, sendEmail } from "@/lib/email";
import { termOf } from "@/lib/pricing";
import { getPricing } from "@/lib/pricing-store";
import { getRequest } from "@/lib/requests";
import { createAdminClient } from "@/lib/supabase/admin";
import { applyEmailChange } from "@/lib/email-change";

/** password null = cuenta creada pendiente de pago (aún sin acceso). */
export type CredentialsResult =
  | { ok: true; email: string; password: string | null; ownerId: string; emailed?: boolean }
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
    feat_feedback: fd.get("feat_feedback") === "on",
    feat_jobs: fd.get("feat_jobs") === "on",
    adjust_service: fd.get("adjust_service") === "on",
    boards_per_qr: boardsPerQr(fd),
  };
}

/** Tableros por QR del plan (por defecto 20; 10 000 o más = sin límite). */
function boardsPerQr(fd: FormData) {
  const n = Number(fd.get("boards_per_qr"));
  return Number.isInteger(n) && n >= 1 && n <= 100000 ? n : 20;
}

async function term(fd: FormData) {
  const t = termOf(await getPricing(), Number(fd.get("term_months")));
  return t ? { term_months: t.months, discount_pct: t.discountPct } : null;
}

/** Correo con el acceso. Devuelve true si se envió. */
async function sendAccess(to: string, company: string, password: string, paidUntil: string) {
  const base = await appUrl();
  return sendEmail({
    to,
    subject: "Tu acceso a Petrus QR",
    html: emailLayout({
      title: `Bienvenido a Petrus QR, ${company}`,
      intro: "Confirmamos tu pago y tu cuenta ya está activa. Estos son tus datos de acceso:",
      rows: [
        ["Entrar en", `${base}/login`],
        ["Correo", to],
        ["Clave temporal", password],
        ["Pagado hasta", fechaCorta(paidUntil)],
      ],
      button: { href: `${base}/login`, label: "Entrar a Petrus QR" },
      outro: "Al entrar por primera vez te pediremos cambiar la clave.",
    }),
  });
}

/**
 * Crea el usuario y su cuenta.
 *  - «Pendiente de pago» (lo normal al venir de una cotización): el usuario
 *    existe con una clave aleatoria que nadie conoce; no puede entrar hasta
 *    que se confirme el pago (activateAccount).
 *  - «Pago verificado»: queda activa, con clave temporal y primer pago.
 */
export async function createAccount(_prev: CredentialsResult | null, fd: FormData): Promise<CredentialsResult> {
  await requireSuperadmin();
  const email = text(fd, "email", 200).toLowerCase();
  const company = text(fd, "company", 120);
  const maxQr = int(fd, "max_qr", 1, 10000);
  const t = await term(fd);
  const activeNow = fd.get("activate") === "now";
  const start = date(fd, "start") ?? todayCL();
  const amountRaw = text(fd, "amount", 20);
  const amount = amountRaw ? int(fd, "amount", 0, 2_000_000_000) : null;
  const requestId = text(fd, "solicitud", 36);
  const req = requestId ? await getRequest(requestId) : null;

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "Correo inválido" };
  if (!company) return { ok: false, error: "Falta el nombre de la empresa" };
  if (!maxQr) return { ok: false, error: "Cantidad de planos inválida" };
  if (!t) return { ok: false, error: "Plazo inválido" };
  if (amountRaw && amount === null) return { ok: false, error: "Monto inválido" };
  if (req && req.status !== "pendiente") return { ok: false, error: "Esa solicitud ya fue atendida" };

  const db = createAdminClient();
  const password = activeNow ? tempPassword() : randomBytes(24).toString("base64url");
  const { data: created, error: authErr } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (authErr || !created.user) {
    const dup = /already|registered|exists/i.test(authErr?.message ?? "");
    return { ok: false, error: dup ? "Ya existe un usuario con ese correo" : (authErr?.message ?? "No se pudo crear el usuario") };
  }
  const ownerId = created.user.id;
  const paidUntil = activeNow ? addMonths(start, t.term_months) : null;

  const { error: accErr } = await db.from("accounts").insert({
    owner_id: ownerId,
    company,
    contact_email: email,
    max_qr: maxQr,
    ...features(fd),
    ...t,
    status: activeNow ? "activa" : "pendiente",
    paid_until: paidUntil,
    must_change_password: true,
    notes: text(fd, "notes", 2000) || null,
    // Datos que el interesado dejó en la cotización.
    contact_name: req?.contact_name ?? null,
    contact_phone: req?.phone ?? null,
    billing_type: req?.billing_type ?? "empresa",
    billing_name: req?.billing_type === "persona" ? req.contact_name : company,
    billing_rut: req?.billing_rut ?? null,
  });
  if (accErr) {
    await db.auth.admin.deleteUser(ownerId); // no dejar un usuario sin cuenta
    return { ok: false, error: accErr.message };
  }
  if (activeNow && paidUntil) {
    await db.from("account_payments").insert({
      owner_id: ownerId,
      months: t.term_months,
      period_from: start,
      period_to: paidUntil,
      amount_clp: amount,
      note: "Alta de la cuenta",
    });
  }
  if (req) {
    await db
      .from("quote_requests")
      .update({ status: activeNow ? "activada" : "cuenta_creada", owner_id: ownerId })
      .eq("id", req.id);
  }

  const emailed = activeNow && paidUntil ? await sendAccess(email, company, password, paidUntil) : false;
  revalidatePath("/admin", "layout");
  return { ok: true, email, password: activeNow ? password : null, ownerId, emailed };
}

/**
 * Pago confirmado de una cuenta pendiente: el periodo parte hoy (o la fecha
 * indicada) por el plazo contratado, se registra el pago y se envía el acceso.
 */
export async function activateAccount(ownerId: string, _prev: CredentialsResult | null, fd: FormData): Promise<CredentialsResult> {
  await requireSuperadmin();
  if (!UUID_RE.test(ownerId)) return { ok: false, error: "Cuenta inválida" };
  const start = date(fd, "start") ?? todayCL();
  const amountRaw = text(fd, "amount", 20);
  const amount = amountRaw ? int(fd, "amount", 0, 2_000_000_000) : null;
  if (amountRaw && amount === null) return { ok: false, error: "Monto inválido" };

  const db = createAdminClient();
  const { data: acc } = await db
    .from("accounts")
    .select("company, contact_email, status, term_months, is_superadmin")
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (!acc || acc.is_superadmin) return { ok: false, error: "Cuenta no encontrada" };
  if (acc.status !== "pendiente") return { ok: false, error: "La cuenta ya está activa" };

  const paidUntil = addMonths(start, acc.term_months);
  const password = tempPassword();
  const { data: user, error: pwErr } = await db.auth.admin.updateUserById(ownerId, { password });
  if (pwErr || !user.user) return { ok: false, error: pwErr?.message ?? "No se pudo preparar el acceso" };

  const { data: changed, error } = await db
    .from("accounts")
    .update({ status: "activa", paid_until: paidUntil, must_change_password: true })
    .eq("owner_id", ownerId)
    .eq("status", "pendiente")
    .select("owner_id");
  if (error) return { ok: false, error: error.message };
  if (!changed?.length) return { ok: false, error: "La cuenta ya fue activada" };

  await db.from("account_payments").insert({
    owner_id: ownerId,
    months: acc.term_months,
    period_from: start,
    period_to: paidUntil,
    amount_clp: amount,
    note: text(fd, "note", 500) || "Alta de la cuenta",
  });
  await db.from("quote_requests").update({ status: "activada" }).eq("owner_id", ownerId).eq("status", "cuenta_creada");

  const email = user.user.email ?? acc.contact_email ?? "";
  const emailed = email ? await sendAccess(email, acc.company, password, paidUntil) : false;
  revalidatePath("/admin", "layout");
  return { ok: true, email, password, ownerId, emailed };
}

/** Datos del paquete, plazo, funciones y (corrección manual) fecha de vencimiento. */
export async function updateAccount(ownerId: string, _prev: SimpleResult | null, fd: FormData): Promise<SimpleResult> {
  await requireSuperadmin();
  if (!UUID_RE.test(ownerId)) return { ok: false, error: "Cuenta inválida" };
  const company = text(fd, "company", 120);
  const maxQr = int(fd, "max_qr", 1, 10000);
  const t = await term(fd);
  const paidUntilRaw = text(fd, "paid_until", 10);
  const paidUntil = date(fd, "paid_until");
  if (!company) return { ok: false, error: "Falta el nombre de la empresa" };
  if (!maxQr) return { ok: false, error: "Cantidad de planos inválida" };
  if (!t) return { ok: false, error: "Plazo inválido" };
  if (paidUntilRaw && !paidUntil) return { ok: false, error: "Fecha de vencimiento inválida" };

  const db = createAdminClient();
  const { data: acc } = await db.from("accounts").select("status").eq("owner_id", ownerId).maybeSingle();
  if (!acc) return { ok: false, error: "Cuenta no encontrada" };
  // Cuenta activa con la fecha vacía = sin vencimiento (ej. cuentas internas ilimitadas).
  const active = acc.status === "activa";

  const { error } = await db
    .from("accounts")
    .update({
      company,
      contact_email: text(fd, "contact_email", 200) || null,
      max_qr: maxQr,
      ...features(fd),
      ...t,
      ...(active ? { paid_until: paidUntil } : {}),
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
 * Registra un pago (renovación). El periodo nuevo parte donde terminó el
 * anterior: si la cuenta llevaba 3 meses caída, esos 3 meses quedan dentro de lo pagado.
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
    .select("paid_until, is_superadmin, status")
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (!acc || acc.is_superadmin) return { ok: false, error: "Cuenta no encontrada" };
  if (acc.status === "pendiente") return { ok: false, error: "La cuenta está pendiente: usa «Pago confirmado: activar»" };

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
  const { data: acc } = await db.from("accounts").select("is_superadmin, status").eq("owner_id", ownerId).maybeSingle();
  if (!acc || acc.is_superadmin) return { ok: false, error: "Cuenta no encontrada" };
  if (acc.status === "pendiente") return { ok: false, error: "La cuenta está pendiente de pago: actívala primero" };

  const password = tempPassword();
  const { data, error } = await db.auth.admin.updateUserById(ownerId, { password });
  if (error || !data.user) return { ok: false, error: error?.message ?? "No se pudo cambiar la clave" };
  await db.from("accounts").update({ must_change_password: true }).eq("owner_id", ownerId);
  revalidatePath(`/admin/cuentas/${ownerId}`);
  return { ok: true, email: data.user.email ?? "", password, ownerId };
}

/**
 * Cambia el correo de acceso de una cuenta (ej. el cliente la pasa a otra
 * persona). La cuenta, su código PQ-…, sus QR y avisos no cambian.
 */
export async function changeLoginEmail(ownerId: string, _prev: SimpleResult | null, fd: FormData): Promise<SimpleResult> {
  await requireSuperadmin();
  if (!UUID_RE.test(ownerId)) return { ok: false, error: "Cuenta inválida" };
  const { data: acc } = await createAdminClient().from("accounts").select("is_superadmin").eq("owner_id", ownerId).maybeSingle();
  if (!acc || acc.is_superadmin) return { ok: false, error: "Cuenta no encontrada" };
  const r = await applyEmailChange(ownerId, text(fd, "new_email", 200));
  if (!r.ok) return r;
  revalidatePath("/admin/cuentas");
  revalidatePath(`/admin/cuentas/${ownerId}`);
  return { ok: true, message: "Correo actualizado. Se avisó al correo anterior y al nuevo" };
}
