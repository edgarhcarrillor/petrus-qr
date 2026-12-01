"use server";

import { CONTACT_EMAIL } from "@/lib/billing";
import { appUrl, emailLayout, sendEmail } from "@/lib/email";
import { createAdminClient } from "@/lib/supabase/admin";

export type LeadResult = { ok: true; name: string } | { ok: false; error: string };

function text(fd: FormData, name: string, max: number) {
  return String(fd.get(name) ?? "").trim().slice(0, max);
}

/** Formulario «Quiero saber más» de la página promocional (/). */
export async function submitLead(_prev: LeadResult | null, fd: FormData): Promise<LeadResult> {
  const name = text(fd, "name", 120);
  // Campo trampa: los humanos no lo ven; los bots lo llenan.
  if (text(fd, "website", 200)) return { ok: true, name };

  const company = text(fd, "company", 120);
  const email = text(fd, "email", 200).toLowerCase();
  const phone = text(fd, "phone", 40);
  const role = text(fd, "role", 80);
  const message = text(fd, "message", 2000);
  const referrer = text(fd, "ref", 40).replace(/[^A-Za-z0-9]/g, "") || null;

  if (!name) return { ok: false, error: "Indica tu nombre" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "El correo no es válido" };

  const db = createAdminClient();

  // Límite simple contra abuso: 3 por correo por hora y 30 en total cada 10 minutos.
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  const tenAgo = new Date(Date.now() - 600_000).toISOString();
  const [byEmail, recent] = await Promise.all([
    db.from("leads").select("id", { count: "exact", head: true }).eq("email", email).gte("created_at", hourAgo),
    db.from("leads").select("id", { count: "exact", head: true }).gte("created_at", tenAgo),
  ]);
  if ((byEmail.count ?? 0) >= 3 || (recent.count ?? 0) >= 30) {
    return { ok: false, error: `Recibimos varios mensajes seguidos. Escríbenos directamente a ${CONTACT_EMAIL}.` };
  }

  const { error } = await db.from("leads").insert({
    name,
    company: company || null,
    email,
    phone: phone || null,
    role: role || null,
    message: message || null,
    referrer,
  });
  if (error) return { ok: false, error: "No pudimos registrar tus datos. Intenta de nuevo en un momento." };

  const rows: [string, string][] = [
    ["Nombre", name],
    ["Correo", email],
  ];
  if (company) rows.push(["Empresa", company]);
  if (role) rows.push(["Cargo / rubro", role]);
  if (phone) rows.push(["Teléfono", phone]);
  if (referrer) rows.push(["Llegó desde el QR", `/q/${referrer}`]);
  if (message) rows.push(["Mensaje", message]);

  const base = await appUrl();
  await Promise.all([
    sendEmail({
      to: CONTACT_EMAIL,
      replyTo: email,
      subject: `Nuevo interesado en Petrus QR: ${company || name}`,
      html: emailLayout({
        title: "Nuevo contacto desde la página de Petrus QR",
        rows,
        button: { href: `${base}/admin/solicitudes`, label: "Ver contactos" },
      }),
    }),
    sendEmail({
      to: email,
      subject: "Gracias por tu interés en Petrus QR",
      html: emailLayout({
        title: `Hola ${name}, gracias por escribirnos`,
        intro:
          "Te contactaremos pronto para mostrarte cómo funciona Petrus QR en tus tableros. Si quieres, ya puedes armar tu paquete y ver el precio:",
        button: { href: `${base}/cotizar${referrer ? `?ref=${referrer}` : ""}`, label: "Cotizar mi paquete" },
        outro: `Cualquier duda, responde este correo o escribe a ${CONTACT_EMAIL}.`,
      }),
    }),
  ]);

  return { ok: true, name };
}
