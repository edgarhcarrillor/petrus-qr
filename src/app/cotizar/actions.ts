"use server";

import { CONTACT_EMAIL } from "@/lib/billing";
import { appUrl, emailLayout, sendEmail } from "@/lib/email";
import { clp, describe, FEATURE_INFO, quote, type FeatureKey } from "@/lib/pricing";
import { getPricing } from "@/lib/pricing-store";
import { formatRut, isValidRut } from "@/lib/rut";
import { createAdminClient } from "@/lib/supabase/admin";

export type QuoteResult =
  | { ok: true; summary: string; total: string; termLabel: string }
  | { ok: false; error: string };

function text(fd: FormData, name: string, max: number) {
  return String(fd.get(name) ?? "").trim().slice(0, max);
}

/**
 * Cotización pública (/cotizar). El precio se recalcula aquí con el catálogo:
 * lo que mande el navegador solo sirve para saber qué eligió.
 */
export async function submitQuote(_prev: QuoteResult | null, fd: FormData): Promise<QuoteResult> {
  const features = Object.fromEntries(FEATURE_INFO.map((f) => [f.key, fd.get(`f_${f.key}`) === "on"])) as Record<
    FeatureKey,
    boolean
  >;
  const sel = { maxQr: Number(fd.get("max_qr")), features, termMonths: Number(fd.get("term")) };
  const q = quote(await getPricing(), sel);
  if (!q) return { ok: false, error: "Elige un paquete válido" };

  // Campo trampa: los humanos no lo ven; los bots lo llenan.
  if (text(fd, "website", 200)) return { ok: true, summary: describe(sel), total: clp(q.total), termLabel: q.term.label };

  const company = text(fd, "company", 120);
  const contactName = text(fd, "contact_name", 120);
  const email = text(fd, "email", 200).toLowerCase();
  const phone = text(fd, "phone", 40);
  const billingType = fd.get("billing_type") === "persona" ? "persona" : "empresa";
  const rutRaw = text(fd, "billing_rut", 20);
  const message = text(fd, "message", 2000);
  const referrer = text(fd, "ref", 40).replace(/[^A-Za-z0-9]/g, "") || null;

  if (!company) return { ok: false, error: "Indica el nombre de tu empresa" };
  if (!contactName) return { ok: false, error: "Indica tu nombre" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "El correo no es válido" };
  if (rutRaw && !isValidRut(rutRaw)) return { ok: false, error: "El RUT no es válido (revisa el dígito verificador)" };

  const db = createAdminClient();

  // Límite simple contra abuso: 3 por correo por hora y 30 en total cada 10 minutos.
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  const tenAgo = new Date(Date.now() - 600_000).toISOString();
  const [byEmail, recent] = await Promise.all([
    db.from("quote_requests").select("id", { count: "exact", head: true }).eq("email", email).gte("created_at", hourAgo),
    db.from("quote_requests").select("id", { count: "exact", head: true }).gte("created_at", tenAgo),
  ]);
  if ((byEmail.count ?? 0) >= 3 || (recent.count ?? 0) >= 30) {
    return { ok: false, error: `Recibimos varias solicitudes seguidas. Escríbenos directamente a ${CONTACT_EMAIL}.` };
  }

  const summary = describe(sel);
  const adjust = fd.get("adjust_service") === "on";
  const { data, error } = await db
    .from("quote_requests")
    .insert({
      kind: "nueva",
      max_qr: sel.maxQr,
      feat_logo: features.logo,
      feat_search: features.search,
      feat_feedback: features.feedback,
      feat_jobs: features.jobs,
      adjust_service: adjust,
      term_months: sel.termMonths,
      discount_pct: q.term.discountPct,
      monthly_clp: q.monthly,
      total_clp: q.total,
      summary,
      company,
      contact_name: contactName,
      email,
      phone: phone || null,
      billing_type: billingType,
      billing_rut: rutRaw ? formatRut(rutRaw) : null,
      message: message || null,
      referrer,
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: "No pudimos registrar tu solicitud. Intenta de nuevo en un momento." };

  const base = await appUrl();
  const rows: [string, string][] = [
    ["Empresa", company],
    ["Contacto", `${contactName} · ${email}${phone ? ` · ${phone}` : ""}`],
    ["Paquete", summary],
    ["Precio de lista", `${clp(q.monthly)} al mes`],
    [`Total ${q.term.label.toLowerCase()}`, `${clp(q.total)} + IVA${q.saving ? ` (ahorra ${clp(q.saving)})` : ""}`],
  ];
  if (adjust) rows.push(["Ajuste de planos", "Quiere cotizarlo"]);
  if (message) rows.push(["Mensaje", message]);

  await Promise.all([
    sendEmail({
      to: CONTACT_EMAIL,
      replyTo: email,
      subject: `Nueva cotización Petrus QR: ${company} — ${clp(q.total)}`,
      html: emailLayout({
        title: "Nueva solicitud de cotización",
        rows,
        button: { href: `${base}/admin/solicitudes/${data.id}`, label: "Ver solicitud y crear cuenta" },
        outro: "La cuenta se crea pendiente de pago y se activa al confirmar el pago.",
      }),
    }),
    sendEmail({
      to: email,
      subject: "Recibimos tu solicitud de Petrus QR",
      html: emailLayout({
        title: `Hola ${contactName}, recibimos tu solicitud`,
        intro: "Te contactaremos para confirmar los detalles y enviarte los datos de pago. Este es el resumen de lo que pediste:",
        rows: rows.filter(([k]) => k !== "Contacto"),
        outro: `Cuando confirmemos el pago te enviaremos tu acceso. Cualquier duda, responde este correo o escribe a ${CONTACT_EMAIL}.`,
      }),
    }),
  ]);

  return { ok: true, summary, total: clp(q.total), termLabel: q.term.label };
}
