"use server";

import { revalidatePath } from "next/cache";
import { requireAccount } from "@/lib/account";
import { boardsUnlimited } from "@/lib/boards";
import { accountCode, parseAccountCode } from "@/lib/account-code";
import { BUCKET } from "@/lib/constants";
import { appUrl, emailLayout, sendEmail } from "@/lib/email";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PageRef } from "@/lib/constants";

type Result = { ok: true; message?: string } | { ok: false; error: string };

const UUID_RE = /^[0-9a-f-]{36}$/i;
const MATCH_ERROR = "El código y el correo no coinciden con ninguna cuenta activa.";

async function loginEmail(db: ReturnType<typeof createAdminClient>, ownerId: string) {
  return (await db.auth.admin.getUserById(ownerId)).data.user?.email?.toLowerCase() ?? null;
}

/**
 * El dueño ofrece un QR a otra cuenta. Debe indicar el código (PQ-…) Y el
 * correo de acceso de esa cuenta: así no se puede adivinar a quién pertenece
 * un código ni equivocarse de cuenta. Nada cambia hasta que la otra acepte.
 */
export async function offerTransfer(qrId: string, _prev: Result | null, fd: FormData): Promise<Result> {
  const { supabase, user, account } = await requireAccount();
  if (!UUID_RE.test(qrId)) return { ok: false, error: "QR inválido" };
  if (!account.editable) return { ok: false, error: "Tu cuenta está en solo lectura por un pago pendiente." };

  const no = parseAccountCode(String(fd.get("code") ?? ""));
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  if (!no) return { ok: false, error: "Escribe el código de la cuenta (ej. PQ-1001)" };
  if (!email) return { ok: false, error: "Escribe el correo de acceso de esa cuenta" };

  // RLS: solo encuentra el QR si es tuyo.
  const { data: qr } = await supabase.from("qr_codes").select("id, title").eq("id", qrId).maybeSingle();
  if (!qr) return { ok: false, error: "QR no encontrado" };

  const db = createAdminClient();
  const { data: target } = await db
    .from("accounts")
    .select("owner_id, company, status, is_superadmin, account_no")
    .eq("account_no", no)
    .maybeSingle();
  if (!target || target.is_superadmin || target.status !== "activa") return { ok: false, error: MATCH_ERROR };
  if ((await loginEmail(db, target.owner_id)) !== email) return { ok: false, error: MATCH_ERROR };
  if (target.owner_id === user.id) return { ok: false, error: "Esa es tu propia cuenta" };

  const { error } = await db.from("qr_transfers").insert({
    qr_id: qr.id,
    from_owner: user.id,
    to_owner: target.owner_id,
    qr_title: qr.title,
  });
  if (error) {
    return { ok: false, error: /duplicate|unique/i.test(error.message) ? "Este QR ya tiene una transferencia pendiente" : error.message };
  }

  await sendEmail({
    to: email,
    subject: `${account.company} quiere transferirte un QR en Petrus QR`,
    html: emailLayout({
      title: "Te quieren transferir un QR",
      intro: `${account.company} quiere pasar a tu cuenta el QR «${qr.title}», con sus planos, historial y avisos. El QR impreso sigue funcionando igual.`,
      rows: [
        ["Desde", `${account.company} (${accountCode(account.account_no)})`],
        ["Hacia", `${target.company} (${accountCode(target.account_no)})`],
        ["QR", qr.title],
      ],
      button: { href: `${await appUrl()}/admin`, label: "Revisar y aceptar" },
      outro: "Al aceptar, el QR ocupa uno de los planos de tu paquete. Si no esperabas esto, recházalo.",
    }),
  });

  revalidatePath(`/admin/qr/${qrId}`);
  return { ok: true, message: `Transferencia enviada a ${target.company}. Queda pendiente hasta que la acepten.` };
}

/** Quien ofreció la transferencia la cancela mientras está pendiente. */
export async function cancelTransfer(transferId: string): Promise<Result> {
  const { user } = await requireAccount();
  if (!UUID_RE.test(transferId)) return { ok: false, error: "Transferencia inválida" };
  const { data, error } = await createAdminClient()
    .from("qr_transfers")
    .update({ status: "cancelada", decided_at: new Date().toISOString() })
    .eq("id", transferId)
    .eq("from_owner", user.id)
    .eq("status", "pendiente")
    .select("qr_id");
  if (error) return { ok: false, error: error.message };
  if (!data?.length) return { ok: false, error: "La transferencia ya no está pendiente" };
  revalidatePath(`/admin/qr/${data[0].qr_id}`);
  return { ok: true };
}

/** La cuenta que recibe rechaza la transferencia. */
export async function rejectTransfer(transferId: string): Promise<Result> {
  const { user, account } = await requireAccount();
  if (!UUID_RE.test(transferId)) return { ok: false, error: "Transferencia inválida" };
  const db = createAdminClient();
  const { data, error } = await db
    .from("qr_transfers")
    .update({ status: "rechazada", decided_at: new Date().toISOString() })
    .eq("id", transferId)
    .eq("to_owner", user.id)
    .eq("status", "pendiente")
    .select("from_owner, qr_title");
  if (error) return { ok: false, error: error.message };
  if (!data?.length) return { ok: false, error: "La transferencia ya no está pendiente" };

  const to = await loginEmail(db, data[0].from_owner);
  if (to) {
    await sendEmail({
      to,
      subject: `Rechazaron la transferencia del QR «${data[0].qr_title}»`,
      html: emailLayout({
        title: "Transferencia rechazada",
        intro: `${account.company} rechazó recibir el QR «${data[0].qr_title}». El QR sigue en tu cuenta, sin cambios.`,
      }),
    });
  }
  revalidatePath("/admin");
  return { ok: true };
}

/**
 * La cuenta que recibe acepta. Pasos, para que el QR nunca quede roto:
 *  1. Copia los archivos a la carpeta del nuevo dueño (los originales siguen).
 *  2. En una transacción (transfer_qr) cambia el dueño y las rutas.
 *  3. Recién entonces borra los archivos originales.
 * Si falla el paso 1 o 2, se borran las copias y todo queda como estaba.
 */
export async function acceptTransfer(transferId: string): Promise<Result> {
  const { supabase, user, account } = await requireAccount();
  if (!UUID_RE.test(transferId)) return { ok: false, error: "Transferencia inválida" };
  if (!account.editable) return { ok: false, error: "Tu cuenta está en solo lectura por un pago pendiente." };

  const db = createAdminClient();
  const { data: t } = await db.from("qr_transfers").select("*").eq("id", transferId).eq("to_owner", user.id).maybeSingle();
  if (!t || t.status !== "pendiente") return { ok: false, error: "La transferencia ya no está pendiente" };

  const { count } = await supabase.from("qr_codes").select("id", { count: "exact", head: true });
  if ((count ?? 0) >= account.max_qr) {
    return {
      ok: false,
      error: `Tu paquete ya usa sus ${account.max_qr} planos. Amplíalo en «Mi cuenta» o libera uno antes de aceptar.`,
    };
  }

  // El QR llega con sus tableros: deben caber en el plan de quien recibe.
  const { count: boardCount } = await db.from("boards").select("id", { count: "exact", head: true }).eq("qr_id", t.qr_id);
  if (!boardsUnlimited(account.boards_per_qr) && (boardCount ?? 0) > account.boards_per_qr) {
    return {
      ok: false,
      error: `Este QR tiene ${boardCount} tableros y tu plan permite ${account.boards_per_qr} por QR. Amplía el plan en «Mi cuenta» antes de aceptar.`,
    };
  }

  // Archivos que usa el QR: hojas, original, índice del buscador y fotos de avisos y trabajos.
  const [versions, reports, jobs] = await Promise.all([
    db.from("qr_versions").select("pages, original_path, index_path").eq("qr_id", t.qr_id),
    db.from("field_reports").select("photo_path").eq("qr_id", t.qr_id),
    db.from("work_orders").select("before_photos, after_photos").eq("qr_id", t.qr_id),
  ]);
  const oldQr = `${t.from_owner}/${t.qr_id}/`;
  const oldAvisos = `${t.from_owner}/avisos/`;
  const oldJobs = `${t.from_owner}/trabajos/`;
  const paths = new Set<string>();
  for (const v of versions.data ?? []) {
    for (const p of (v.pages ?? []) as PageRef[]) paths.add(p.path);
    if (v.original_path) paths.add(v.original_path);
    if (v.index_path) paths.add(v.index_path);
  }
  for (const r of reports.data ?? []) if (r.photo_path) paths.add(r.photo_path);
  for (const j of jobs.data ?? []) for (const p of [...(j.before_photos ?? []), ...(j.after_photos ?? [])]) paths.add(p);
  const moves = [...paths]
    .map((from) => ({
      from,
      to: from.startsWith(oldQr)
        ? `${t.to_owner}/${t.qr_id}/${from.slice(oldQr.length)}`
        : from.startsWith(oldAvisos)
          ? `${t.to_owner}/avisos/${from.slice(oldAvisos.length)}`
          : from.startsWith(oldJobs)
            ? `${t.to_owner}/trabajos/${from.slice(oldJobs.length)}`
            : null,
    }))
    .filter((m): m is { from: string; to: string } => !!m.to);

  const storage = db.storage.from(BUCKET);
  const copied: string[] = [];
  for (const m of moves) {
    const { error } = await storage.copy(m.from, m.to);
    if (error && !/exists/i.test(error.message)) {
      if (copied.length) await storage.remove(copied);
      return { ok: false, error: "No se pudieron copiar los archivos del QR. Intenta de nuevo." };
    }
    copied.push(m.to);
  }

  const { error: rpcErr } = await db.rpc("transfer_qr", { p_transfer: transferId });
  if (rpcErr) {
    if (copied.length) await storage.remove(copied);
    return { ok: false, error: rpcErr.message };
  }

  if (moves.length) await storage.remove(moves.map((m) => m.from));

  const to = await loginEmail(db, t.from_owner);
  if (to) {
    await sendEmail({
      to,
      subject: `Se completó la transferencia del QR «${t.qr_title}»`,
      html: emailLayout({
        title: "Transferencia completada",
        intro: `${account.company} aceptó el QR «${t.qr_title}». Ya no aparece en tu cuenta. El QR impreso sigue funcionando.`,
      }),
    });
  }

  revalidatePath("/admin", "layout");
  return { ok: true, message: `«${t.qr_title}» ya está en tu cuenta.` };
}
