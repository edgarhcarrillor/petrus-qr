import "server-only";
import { headers } from "next/headers";
import { CONTACT_EMAIL } from "@/lib/billing";
import { qrBaseUrl } from "@/lib/constants";

/**
 * Envío de correos con Resend (https://resend.com), por su API HTTP.
 * Sin RESEND_API_KEY no se envía nada (devuelve false) y el resto sigue
 * funcionando: las solicitudes quedan igual en la base y en el panel.
 */
export async function sendEmail(msg: { to: string; subject: string; html: string; replyTo?: string }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || "Petrus QR <no-reply@petrustechgroup.com>",
        to: [msg.to],
        subject: msg.subject,
        html: msg.html,
        reply_to: msg.replyTo ?? CONTACT_EMAIL,
      }),
    });
    if (!res.ok) console.error("Resend:", res.status, await res.text());
    return res.ok;
  } catch (err) {
    console.error("Resend:", err);
    return false;
  }
}

/** URL pública de la app (para los enlaces de los correos). */
export async function appUrl() {
  const env = qrBaseUrl();
  if (env) return env;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export function esc(s: string | null | undefined) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Plantilla simple: título, filas clave/valor, botón opcional y pie. */
export function emailLayout(opts: {
  title: string;
  intro?: string;
  rows?: [string, string][];
  button?: { href: string; label: string };
  outro?: string;
}) {
  const rows = (opts.rows ?? [])
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#5b6b80;vertical-align:top;white-space:nowrap">${esc(k)}</td><td style="padding:6px 0;color:#0f1b2d">${esc(v)}</td></tr>`,
    )
    .join("");
  return `<!doctype html><html><body style="margin:0;background:#f5f7fa;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">
  <p style="margin:0 0 16px;font-weight:700;font-size:18px;color:#0f1b2d">Petrus QR <span style="font-weight:400;color:#5b6b80;font-size:13px">· duro como la roca</span></p>
  <div style="background:#ffffff;border:1px solid #dde3ea;border-radius:12px;padding:24px">
    <h1 style="margin:0 0 12px;font-size:20px;color:#0f1b2d">${esc(opts.title)}</h1>
    ${opts.intro ? `<p style="margin:0 0 16px;color:#0f1b2d;line-height:1.5">${esc(opts.intro)}</p>` : ""}
    ${rows ? `<table style="border-collapse:collapse;font-size:14px;margin:0 0 16px">${rows}</table>` : ""}
    ${opts.button ? `<a href="${esc(opts.button.href)}" style="display:inline-block;background:#0b5cad;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 18px;border-radius:8px">${esc(opts.button.label)}</a>` : ""}
    ${opts.outro ? `<p style="margin:16px 0 0;color:#5b6b80;font-size:13px;line-height:1.5">${esc(opts.outro)}</p>` : ""}
  </div>
  <p style="margin:16px 0 0;color:#5b6b80;font-size:12px">© Petrus Tech Group · Ventas y soporte: ${esc(CONTACT_EMAIL)}</p>
</div></body></html>`;
}
