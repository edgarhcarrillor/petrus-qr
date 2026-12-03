"use server";

import { revalidatePath } from "next/cache";
import { requireSuperadmin } from "@/lib/account";
import { addDays, fechaCorta, todayCL } from "@/lib/billing";
import { appUrl, emailLayout, sendEmail } from "@/lib/email";
import { clp } from "@/lib/pricing";
import { getRequest } from "@/lib/requests";
import { createAdminClient } from "@/lib/supabase/admin";

export type SimpleResult = { ok: true; message?: string } | { ok: false; error: string };

export async function discardRequest(id: string): Promise<SimpleResult> {
  await requireSuperadmin();
  const req = await getRequest(id);
  if (!req || req.status !== "pendiente") return { ok: false, error: "La solicitud ya no está pendiente" };
  const { error } = await createAdminClient().from("quote_requests").update({ status: "descartada" }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/**
 * Ampliación pagada: aplica lo pedido (funciones / más planos) a la cuenta y
 * registra el pago prorrateado. El vencimiento no cambia.
 */
export async function activateUpgrade(id: string): Promise<SimpleResult> {
  await requireSuperadmin();
  const req = await getRequest(id);
  if (!req || req.kind !== "ampliacion" || req.status !== "pendiente" || !req.owner_id) {
    return { ok: false, error: "La solicitud ya no está pendiente" };
  }
  const db = createAdminClient();
  const { data: acc } = await db
    .from("accounts")
    .select("paid_until, contact_email, billing_email, contact_name")
    .eq("owner_id", req.owner_id)
    .maybeSingle();
  if (!acc) return { ok: false, error: "La cuenta ya no existe" };

  const { error } = await db
    .from("accounts")
    .update({
      max_qr: req.max_qr,
      feat_logo: req.feat_logo,
      feat_search: req.feat_search,
      feat_feedback: req.feat_feedback,
      feat_jobs: req.feat_jobs,
    })
    .eq("owner_id", req.owner_id);
  if (error) return { ok: false, error: error.message };

  const today = todayCL();
  const until = acc.paid_until && acc.paid_until > today ? acc.paid_until : addDays(today, 1);
  await db.from("account_payments").insert({
    owner_id: req.owner_id,
    months: Math.max(1, req.months_charged ?? 1),
    period_from: today,
    period_to: until,
    amount_clp: req.total_clp,
    note: `Ampliación: ${req.summary}`,
  });
  await db.from("quote_requests").update({ status: "activada" }).eq("id", id);

  const to = acc.billing_email ?? acc.contact_email;
  if (to) {
    await sendEmail({
      to,
      subject: "Activamos lo que contrataste en Petrus QR",
      html: emailLayout({
        title: "¡Listo! Ya está activo",
        intro: `Confirmamos tu pago de ${clp(req.total_clp)} + IVA. Ya puedes usar: ${req.summary}.`,
        rows: acc.paid_until ? [["Tu periodo pagado sigue hasta", fechaCorta(acc.paid_until)]] : [],
        button: { href: `${await appUrl()}/admin/cuenta`, label: "Ver mi cuenta" },
      }),
    });
  }

  revalidatePath("/admin", "layout");
  return { ok: true, message: "Activado" };
}

/** Contacto de la página promocional: marcar como contactado o descartado. */
export async function setLeadStatus(id: string, status: string): Promise<SimpleResult> {
  await requireSuperadmin();
  if (!["nuevo", "contactado", "descartado"].includes(status)) return { ok: false, error: "Estado inválido" };
  const { error } = await createAdminClient().from("leads").update({ status }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin", "layout");
  return { ok: true };
}
