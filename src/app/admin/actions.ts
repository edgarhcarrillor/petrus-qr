"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { saveBoards } from "@/lib/boards-import";
import { friendlyDbError, requireAccount } from "@/lib/account";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { BUCKET, type ContentKind, type PageRef } from "@/lib/constants";
import { newSlug } from "@/lib/slug";
import { formatRut, isValidRut } from "@/lib/rut";
import { CONTACT_EMAIL } from "@/lib/billing";
import { appUrl, emailLayout, sendEmail } from "@/lib/email";
import { clp } from "@/lib/pricing";
import { getPricing } from "@/lib/pricing-store";
import { upgradeOffer, type UpgradeTarget } from "@/lib/upgrades";
import { createClient as createAnonClient } from "@supabase/supabase-js";
import { EMAIL_RE, issueEmailChangeToken } from "@/lib/email-change";

export type ActionResult = { ok: true } | { ok: false; error: string };

function clean(v: FormDataEntryValue | null, max: number) {
  return String(v ?? "").trim().slice(0, max);
}

/** Sitio o sector elegido (la base comprueba que sea de la cuenta y arma la etiqueta). */
function areaField(formData: FormData) {
  const v = clean(formData.get("area_id"), 36);
  return /^[0-9a-f-]{36}$/i.test(v) ? v : null;
}

function parseBoardsField(v: FormDataEntryValue | null): unknown[] | null {
  if (typeof v !== "string" || !v) return null;
  try {
    const parsed = JSON.parse(v);
    return Array.isArray(parsed) && parsed.length ? parsed : null;
  } catch {
    return null;
  }
}

export async function createQr(formData: FormData) {
  const { supabase, user, account } = await requireAccount();
  if (!account.editable || account.is_superadmin) redirect("/admin");
  const title = clean(formData.get("title"), 120);
  const description = clean(formData.get("description"), 1000) || null;
  const areaId = areaField(formData);
  if (!title) throw new Error("El nombre es obligatorio");
  const rawId = clean(formData.get("id"), 36);
  const id = /^[0-9a-f-]{36}$/i.test(rawId) ? rawId : crypto.randomUUID();

  // Reintenta ante el improbable choque de slug (unique).
  for (let i = 0; i < 5; i++) {
    const { data, error } = await supabase
      .from("qr_codes")
      .insert({ id, owner_id: user.id, slug: newSlug(), title, description, area_id: areaId })
      .select("id")
      .single();
    // Mismo formulario enviado dos veces: el QR ya existe, se va a él.
    if (error?.code === "23505" && /qr_codes_pkey/.test(error.message)) {
      const { data: mine } = await supabase.from("qr_codes").select("id").eq("id", id).maybeSingle();
      if (mine) redirect(`/admin/qr/${id}`);
      throw new Error("No se pudo crear el QR, intenta de nuevo");
    }
    if (!error && data) {
      revalidatePath("/admin");
      // Tableros cargados en el mismo formulario (CSV o Excel leído en el navegador).
      const boards = parseBoardsField(formData.get("boards"));
      if (boards) {
        const r = await saveBoards(supabase, user.id, account.boards_per_qr, data.id, boards);
        if (!r.ok) redirect(`/admin/qr/${data.id}/tableros?error=${encodeURIComponent(r.error)}`);
      }
      redirect(`/admin/qr/${data.id}`);
    }
    if (error?.code === "P0001") redirect("/admin/nuevo"); // límite del paquete
    if (error && error.code !== "23505") throw new Error(friendlyDbError(error));
  }
  throw new Error("No se pudo generar un código único, intenta de nuevo");
}

export async function updateQrMeta(qrId: string, formData: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const title = clean(formData.get("title"), 120);
  if (!title) return { ok: false, error: "El nombre es obligatorio" };
  const { error } = await supabase
    .from("qr_codes")
    .update({
      title,
      description: clean(formData.get("description"), 1000) || null,
      area_id: areaField(formData),
      show_logo: formData.get("show_logo") === "on",
      search_enabled: formData.get("search_enabled") === "on",
      feedback_enabled: formData.get("feedback_enabled") === "on",
      report_serial_required: formData.get("report_serial_required") === "on",
    })
    .eq("id", qrId);
  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidatePath(`/admin/qr/${qrId}`);
  revalidatePath("/admin");
  revalidatePath("/admin/estructura");
  return { ok: true };
}

export async function setQrActive(qrId: string, active: boolean): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("qr_codes").update({ is_active: active }).eq("id", qrId);
  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidatePath(`/admin/qr/${qrId}`);
  revalidatePath("/admin");
  return { ok: true };
}

export type PublishInput = {
  qrId: string;
  versionId: string;
  kind: ContentKind;
  linkUrl?: string;
  body?: string;
  originalPath?: string;
  originalName?: string;
  pages?: PageRef[];
  searchable?: boolean;
  indexPath?: string;
};

/**
 * Registra una versión nueva y la deja como contenido actual del QR.
 * Los archivos ya fueron subidos por el navegador a <uid>/<qrId>/<versionId>/.
 */
export async function publishVersion(input: PublishInput): Promise<ActionResult> {
  const { supabase, user, account } = await requireAccount();
  if (!account.editable) return { ok: false, error: friendlyDbError({ code: "42501", message: "" }) };
  const prefix = `${user.id}/${input.qrId}/${input.versionId}/`;
  const inPrefix = (p?: string) => !p || p.startsWith(prefix);

  if (!/^[0-9a-f-]{36}$/i.test(input.versionId)) return { ok: false, error: "Versión inválida" };
  if (
    !inPrefix(input.originalPath) ||
    !inPrefix(input.indexPath) ||
    !(input.pages ?? []).every((p) => inPrefix(p.path))
  ) {
    return { ok: false, error: "Ruta de archivo inválida" };
  }

  const row: Record<string, unknown> = {
    id: input.versionId,
    qr_id: input.qrId,
    owner_id: user.id,
    kind: input.kind,
  };
  if (input.kind === "link") {
    const url = (input.linkUrl ?? "").trim();
    try {
      const u = new URL(url);
      if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
    } catch {
      return { ok: false, error: "El link debe empezar con https://" };
    }
    row.link_url = url;
  } else if (input.kind === "text") {
    const body = (input.body ?? "").trim();
    if (!body) return { ok: false, error: "El texto está vacío" };
    row.body = body.slice(0, 20000);
  } else {
    if (!input.pages?.length) return { ok: false, error: "No hay páginas" };
    row.pages = input.pages.map((p) => ({
      path: p.path,
      width: Math.round(p.width),
      height: Math.round(p.height),
      ...(p.name ? { name: String(p.name).slice(0, 90) } : {}),
    }));
    row.searchable = input.kind === "pdf" && account.feat_search && !!input.searchable && !!input.indexPath;
    row.index_path = row.searchable ? input.indexPath : null;
    row.original_path = input.originalPath ?? null;
    row.original_name = input.originalName?.slice(0, 200) ?? null;
    row.body = input.body?.trim().slice(0, 20000) || null;
  }

  const { error: insErr } = await supabase.from("qr_versions").insert(row);
  if (insErr) return { ok: false, error: friendlyDbError(insErr) };

  const { error: updErr } = await supabase
    .from("qr_codes")
    .update({ current_version_id: input.versionId })
    .eq("id", input.qrId);
  if (updErr) return { ok: false, error: friendlyDbError(updErr) };

  revalidatePath(`/admin/qr/${input.qrId}`);
  revalidatePath("/admin");
  return { ok: true };
}

export type ReviseInput = {
  qrId: string;
  fromVersionId: string;
  /** Nombre del QR (lo que el técnico ve arriba). */
  title?: string;
  /** Nota visible (PDF/imagen) o texto completo (versión de texto). */
  body?: string;
  linkUrl?: string;
  /** Nombre de cada hoja, en el mismo orden. */
  pageNames?: string[];
  searchable?: boolean;
};

/**
 * Edita lo que se muestra sin volver a subir el archivo: crea una versión nueva
 * con los cambios (copiando sus imágenes a su propia carpeta) y la deja como actual.
 * La versión de origen queda en el historial.
 */
export async function reviseVersion(input: ReviseInput): Promise<ActionResult> {
  const { supabase, user, account } = await requireAccount();
  if (!account.editable) return { ok: false, error: friendlyDbError({ code: "42501", message: "" }) };

  const { data } = await supabase
    .from("qr_versions")
    .select("*")
    .eq("id", input.fromVersionId)
    .eq("qr_id", input.qrId)
    .maybeSingle();
  const from = data as import("@/lib/types").QrVersion | null;
  if (!from) return { ok: false, error: "Versión no encontrada" };
  const title = input.title === undefined ? undefined : input.title.trim().slice(0, 120);
  if (title === "") return { ok: false, error: "El nombre es obligatorio" };

  const versionId = crypto.randomUUID();
  const qrPrefix = `${user.id}/${input.qrId}/`;
  const newPrefix = `${qrPrefix}${versionId}/`;
  const files = [from.original_path, from.index_path, ...from.pages.map((p) => p.path)].filter(
    (p): p is string => !!p,
  );
  if (!files.every((p) => p.startsWith(qrPrefix))) return { ok: false, error: "Ruta de archivo inválida" };
  const moved = (p: string) => newPrefix + p.slice(p.lastIndexOf("/") + 1);

  const row: Record<string, unknown> = { id: versionId, qr_id: input.qrId, owner_id: user.id, kind: from.kind };
  if (from.kind === "link") {
    const url = (input.linkUrl ?? "").trim();
    try {
      const u = new URL(url);
      if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
    } catch {
      return { ok: false, error: "El link debe empezar con https://" };
    }
    row.link_url = url;
  } else if (from.kind === "text") {
    const body = (input.body ?? "").trim();
    if (!body) return { ok: false, error: "El texto está vacío" };
    row.body = body.slice(0, 20000);
  } else {
    const names = input.pageNames ?? [];
    row.pages = from.pages.map((p, i) => {
      const name = (names[i] ?? p.name ?? "").trim().slice(0, 90);
      return { path: moved(p.path), width: p.width, height: p.height, ...(name ? { name } : {}) };
    });
    // El buscador necesita el índice del PDF original: solo se puede activar si ya existía.
    const searchable = from.kind === "pdf" && account.feat_search && !!input.searchable && !!from.index_path;
    row.searchable = searchable;
    // El índice se conserva aunque se apague el buscador, para volver a encenderlo.
    row.index_path = from.index_path ? moved(from.index_path) : null;
    row.original_path = from.original_path ? moved(from.original_path) : null;
    row.original_name = from.original_name;
    row.body = input.body?.trim().slice(0, 500) || null;
  }

  // Cada versión tiene su carpeta: así borrar una nunca rompe otra.
  const toCopy = from.kind === "pdf" || from.kind === "image"
    ? [from.original_path, from.index_path, ...from.pages.map((p) => p.path)].filter(
        (p): p is string => !!p,
      )
    : [];
  const storage = createAdminClient().storage.from(BUCKET);
  const copied: string[] = [];
  for (const path of toCopy) {
    const { error } = await storage.copy(path, moved(path));
    if (error) {
      if (copied.length) await storage.remove(copied);
      return { ok: false, error: "No se pudieron copiar los archivos. Intenta de nuevo." };
    }
    copied.push(moved(path));
  }

  const { error: insErr } = await supabase.from("qr_versions").insert(row);
  if (insErr) {
    if (copied.length) await storage.remove(copied);
    return { ok: false, error: friendlyDbError(insErr) };
  }
  const { error: updErr } = await supabase
    .from("qr_codes")
    .update({ current_version_id: versionId, ...(title ? { title } : {}) })
    .eq("id", input.qrId);
  if (updErr) return { ok: false, error: friendlyDbError(updErr) };

  revalidatePath(`/admin/qr/${input.qrId}`);
  revalidatePath("/admin");
  return { ok: true };
}

/**
 * QR comprometido (el código circuló fuera de la operación): le da un código
 * nuevo al mismo QR, con sus planos, historial, tableros, avisos y trabajos.
 * El viejo queda retirado: al escanearlo dice «Este QR fue reemplazado».
 * Hay que imprimir y pegar el QR nuevo.
 */
export async function replaceQrCode(qrId: string): Promise<ActionResult> {
  const { supabase, account } = await requireAccount();
  if (!account.editable) return { ok: false, error: friendlyDbError({ code: "42501", message: "" }) };
  const { data: qr } = await supabase.from("qr_codes").select("id, slug").eq("id", qrId).maybeSingle();
  if (!qr) return { ok: false, error: "QR no encontrado" };

  const db = createAdminClient();
  let slug = "";
  for (let i = 0; i < 5 && !slug; i++) {
    const s = newSlug();
    const [a, b] = await Promise.all([
      db.from("qr_codes").select("id").eq("slug", s).maybeSingle(),
      db.from("qr_retired_slugs").select("slug").eq("slug", s).maybeSingle(),
    ]);
    if (!a.data && !b.data) slug = s;
  }
  if (!slug) return { ok: false, error: "No se pudo generar el código. Intenta de nuevo." };

  const { error: retErr } = await db.from("qr_retired_slugs").insert({ slug: qr.slug, qr_id: qr.id });
  if (retErr) return { ok: false, error: friendlyDbError(retErr) };
  const { error } = await db.from("qr_codes").update({ slug }).eq("id", qr.id);
  if (error) {
    await db.from("qr_retired_slugs").delete().eq("slug", qr.slug);
    return { ok: false, error: friendlyDbError(error) };
  }
  revalidatePath(`/admin/qr/${qrId}`);
  revalidatePath("/admin");
  return { ok: true };
}

export async function setCurrentVersion(qrId: string, versionId: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const { data: v } = await supabase
    .from("qr_versions")
    .select("id")
    .eq("id", versionId)
    .eq("qr_id", qrId)
    .maybeSingle();
  if (!v) return { ok: false, error: "Versión no encontrada" };
  const { error } = await supabase.from("qr_codes").update({ current_version_id: versionId }).eq("id", qrId);
  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidatePath(`/admin/qr/${qrId}`);
  return { ok: true };
}

async function removeFolder(supabase: Awaited<ReturnType<typeof requireUser>>["supabase"], folder: string) {
  // Storage no borra carpetas: lista y borra archivos (y subcarpetas, 1 nivel).
  const { data } = await supabase.storage.from(BUCKET).list(folder, { limit: 1000 });
  if (!data?.length) return;
  const files: string[] = [];
  for (const item of data) {
    if (item.id) files.push(`${folder}/${item.name}`);
    else await removeFolder(supabase, `${folder}/${item.name}`);
  }
  if (files.length) await supabase.storage.from(BUCKET).remove(files);
}

export async function deleteVersion(qrId: string, versionId: string): Promise<ActionResult> {
  const { supabase, user } = await requireUser();
  const { data: qr } = await supabase.from("qr_codes").select("current_version_id").eq("id", qrId).single();
  if (qr?.current_version_id === versionId) {
    return { ok: false, error: "No puedes borrar la versión que se está mostrando" };
  }
  const { error } = await supabase.from("qr_versions").delete().eq("id", versionId).eq("qr_id", qrId);
  if (error) return { ok: false, error: friendlyDbError(error) };
  await removeFolder(supabase, `${user.id}/${qrId}/${versionId}`);
  revalidatePath(`/admin/qr/${qrId}`);
  return { ok: true };
}

export async function deleteQr(qrId: string) {
  const { supabase, user } = await requireUser();
  const { error } = await supabase.from("qr_codes").delete().eq("id", qrId);
  if (error) throw new Error(error.message);
  // Solo la carpeta del QR (sus planos). Los avisos y sus fotos (<dueño>/avisos/)
  // se conservan: son registro de la gestión del cliente.
  await removeFolder(supabase, `${user.id}/${qrId}`);
  revalidatePath("/admin");
  redirect("/admin");
}

/** URL firmada corta para que el admin descargue el archivo ORIGINAL. */
export async function originalDownloadUrl(path: string): Promise<string | null> {
  const { supabase, user } = await requireUser();
  if (!path.startsWith(`${user.id}/`)) return null;
  const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60, { download: true });
  return data?.signedUrl ?? null;
}

export async function signOut() {
  const { supabase } = await requireUser();
  await supabase.auth.signOut();
  redirect("/login");
}

// ─── Logo de la empresa ─────────────────────────────────────────────────────

/** Registra el logo ya subido (PNG normalizado en <uid>/brand/) y borra el anterior. */
export async function saveLogo(path: string, aspect: number): Promise<ActionResult> {
  const { supabase, user, account } = await requireAccount();
  if (!account.feat_logo) return { ok: false, error: "Tu paquete no incluye logo en el QR" };
  if (!path.startsWith(`${user.id}/brand/`) || !/\.png$/.test(path)) return { ok: false, error: "Ruta inválida" };
  if (!(aspect >= 0.1 && aspect <= 10)) return { ok: false, error: "Proporción del logo fuera de rango" };

  const { data: prev } = await supabase
    .from("owner_settings")
    .select("logo_path")
    .eq("owner_id", user.id)
    .maybeSingle();
  const { error } = await supabase
    .from("owner_settings")
    .upsert({ owner_id: user.id, logo_path: path, logo_aspect: aspect });
  if (error) return { ok: false, error: friendlyDbError(error) };
  if (prev?.logo_path && prev.logo_path !== path) await supabase.storage.from(BUCKET).remove([prev.logo_path]);

  revalidatePath("/admin", "layout");
  return { ok: true };
}

export async function removeLogo(): Promise<ActionResult> {
  const { supabase, user } = await requireUser();
  const { data: prev } = await supabase
    .from("owner_settings")
    .select("logo_path")
    .eq("owner_id", user.id)
    .maybeSingle();
  const { error } = await supabase
    .from("owner_settings")
    .upsert({ owner_id: user.id, logo_path: null, logo_aspect: null });
  if (error) return { ok: false, error: friendlyDbError(error) };
  if (prev?.logo_path) await supabase.storage.from(BUCKET).remove([prev.logo_path]);
  revalidatePath("/admin", "layout");
  return { ok: true };
}

// ─── Contraseña ─────────────────────────────────────────────────────────────

export async function changePassword(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const { supabase, user } = await requireUser();
  const password = String(formData.get("password") ?? "");
  const repeat = String(formData.get("repeat") ?? "");
  if (password.length < 10) return { ok: false, error: "Usa al menos 10 caracteres" };
  if (password !== repeat) return { ok: false, error: "Las contraseñas no coinciden" };
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { ok: false, error: error.message };
  await createAdminClient().from("accounts").update({ must_change_password: false }).eq("owner_id", user.id);
  revalidatePath("/admin", "layout");
  redirect("/admin");
}

// ─── Mi cuenta: contacto y facturación ──────────────────────────────────────

/**
 * El cliente actualiza SOLO sus datos de contacto y facturación (no el paquete
 * ni el vencimiento). Se permite aunque la cuenta esté en solo lectura: los
 * necesita para pagar.
 */
export async function updateMyAccount(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const { user } = await requireUser();
  const type = formData.get("billing_type") === "persona" ? "persona" : "empresa";
  const rutRaw = clean(formData.get("billing_rut"), 20);
  if (rutRaw && !isValidRut(rutRaw)) return { ok: false, error: "El RUT no es válido (revisa el dígito verificador)" };
  const billingEmail = clean(formData.get("billing_email"), 200);
  if (billingEmail && !EMAIL_RE.test(billingEmail)) {
    return { ok: false, error: "El correo de facturación no es válido" };
  }

  const row = {
    contact_name: clean(formData.get("contact_name"), 120) || null,
    contact_phone: clean(formData.get("contact_phone"), 40) || null,
    billing_type: type,
    billing_name: clean(formData.get("billing_name"), 160) || null,
    billing_rut: rutRaw ? formatRut(rutRaw) : null,
    billing_giro: type === "empresa" ? clean(formData.get("billing_giro"), 160) || null : null,
    billing_address: clean(formData.get("billing_address"), 200) || null,
    billing_comuna: clean(formData.get("billing_comuna"), 80) || null,
    billing_city: clean(formData.get("billing_city"), 80) || null,
    billing_email: billingEmail || null,
  };
  if (type === "empresa" && (!row.billing_name || !row.billing_rut || !row.billing_giro || !row.billing_address || !row.billing_comuna)) {
    return { ok: false, error: "Para factura completa razón social, RUT, giro, dirección y comuna" };
  }

  const { error } = await createAdminClient().from("accounts").update(row).eq("owner_id", user.id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin/cuenta");
  return { ok: true };
}

// ─── Contratar funciones o más planos (ampliación prorrateada) ──────────────

/**
 * El cliente pide una ampliación. Se recalcula el monto en el servidor, se
 * guarda como solicitud pendiente y se avisa a ventas. Se activa cuando el
 * superadmin confirma el pago.
 */
export async function requestUpgrade(target: UpgradeTarget): Promise<ActionResult> {
  const { user, account } = await requireAccount();
  const offer = upgradeOffer(account, await getPricing(), target);
  if (!offer.ok) return { ok: false, error: offer.reason };

  const db = createAdminClient();
  const { count } = await db
    .from("quote_requests")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", user.id)
    .eq("status", "pendiente");
  if ((count ?? 0) > 0) {
    return { ok: false, error: "Ya tienes una solicitud pendiente de pago. Cuando la activemos podrás pedir otra." };
  }

  const { data, error } = await db
    .from("quote_requests")
    .insert({
      kind: "ampliacion",
      owner_id: user.id,
      max_qr: offer.next.maxQr,
      feat_logo: offer.next.features.logo,
      feat_search: offer.next.features.search,
      feat_feedback: offer.next.features.feedback,
      feat_jobs: offer.next.features.jobs,
      term_months: account.term_months,
      discount_pct: account.discount_pct,
      monthly_clp: offer.monthlyNew,
      total_clp: offer.amount,
      months_charged: offer.months,
      summary: offer.summary,
      company: account.company,
      contact_name: account.contact_name,
      email: user.email ?? account.contact_email,
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: "No pudimos registrar la solicitud. Intenta de nuevo." };

  const base = await appUrl();
  const rows: [string, string][] = [
    ["Pide", offer.summary],
    ["Meses que quedan del periodo", String(offer.months)],
    ["Descuento del contrato", `${account.discount_pct}%`],
    ["A pagar", `${clp(offer.amount)} + IVA`],
    ["Nuevo precio de lista", `${clp(offer.monthlyNew)} al mes`],
  ];
  await Promise.all([
    sendEmail({
      to: CONTACT_EMAIL,
      replyTo: user.email ?? undefined,
      subject: `Ampliación Petrus QR: ${account.company} — ${clp(offer.amount)}`,
      html: emailLayout({
        title: `${account.company} quiere ampliar su paquete`,
        rows,
        button: { href: `${base}/admin/solicitudes/${data.id}`, label: "Ver solicitud" },
        outro: "Se activa en la cuenta al tocar «Pagado: activar».",
      }),
    }),
    user.email
      ? sendEmail({
          to: account.billing_email ?? user.email,
          subject: "Recibimos tu solicitud en Petrus QR",
          html: emailLayout({
            title: "Recibimos tu solicitud",
            intro: "Te enviaremos los datos de pago. Apenas lo confirmemos, se activa en tu cuenta.",
            rows,
          }),
        })
      : Promise.resolve(false),
  ]);

  revalidatePath("/admin/cuenta");
  return { ok: true };
}

// ─── Mi cuenta: nombre y correo de acceso ───────────────────────────────────

/** Nombre de quien usa la cuenta (para el saludo «Hola, …»). */
export async function updateMyName(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const { user } = await requireUser();
  const name = clean(formData.get("contact_name"), 120);
  if (!name) return { ok: false, error: "Escribe tu nombre" };
  const { error } = await createAdminClient().from("accounts").update({ contact_name: name }).eq("owner_id", user.id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin", "layout");
  return { ok: true };
}

export type EmailChangeResult = { ok: true; sentTo: string } | { ok: false; error: string };

/**
 * El cliente pide cambiar su correo de acceso. Confirma con su contraseña y le
 * llega un enlace al correo NUEVO; el cambio se aplica al abrirlo
 * (/cuenta/correo). La cuenta y su código no cambian.
 */
export async function requestEmailChange(_prev: EmailChangeResult | null, formData: FormData): Promise<EmailChangeResult> {
  const { user, account } = await requireAccount();
  const from = user.email?.toLowerCase();
  const to = clean(formData.get("new_email"), 200).toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!from) return { ok: false, error: "Tu cuenta no tiene correo" };
  if (!EMAIL_RE.test(to)) return { ok: false, error: "El correo nuevo no es válido" };
  if (to === from) return { ok: false, error: "Ese ya es tu correo de acceso" };
  if (!password) return { ok: false, error: "Escribe tu contraseña actual" };

  // Verifica la contraseña sin tocar la sesión actual.
  const probe = createAnonClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: pwErr } = await probe.auth.signInWithPassword({ email: from, password });
  if (pwErr) return { ok: false, error: "La contraseña no es correcta" };
  await probe.auth.signOut({ scope: "local" }).catch(() => {});

  const link = `${await appUrl()}/cuenta/correo?t=${encodeURIComponent(issueEmailChangeToken(user.id, from, to))}`;
  const sent = await sendEmail({
    to,
    subject: "Confirma tu nuevo correo de acceso a Petrus QR",
    html: emailLayout({
      title: "Confirma el cambio de correo",
      intro: `Pediste que la cuenta ${account.company} se use con este correo. Confírmalo con el botón (vence en 24 horas).`,
      rows: [
        ["Código de cuenta", account.account_no ? `PQ-${account.account_no}` : "—"],
        ["Correo actual", from],
        ["Correo nuevo", to],
      ],
      button: { href: link, label: "Confirmar nuevo correo" },
      outro: "Si no pediste este cambio, ignora este mensaje: no se cambiará nada.",
    }),
  });
  if (!sent) return { ok: false, error: `No pudimos enviar el correo de confirmación. Escribe a ${CONTACT_EMAIL}.` };
  return { ok: true, sentTo: to };
}
