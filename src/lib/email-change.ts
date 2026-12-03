import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { emailLayout, sendEmail } from "@/lib/email";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Cambio del correo de acceso de una cuenta. La cuenta (owner_id, su código
 * PQ-…, sus QR y avisos) no cambia: solo el correo con que se entra.
 *
 *  - El superadmin lo cambia directo (applyEmailChange).
 *  - El cliente lo pide desde «Mi cuenta»: le llega un enlace al correo NUEVO
 *    (así se comprueba que existe y es suyo) que vence en 24 h.
 */

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TTL_S = 60 * 60 * 24;

function key() {
  const k = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!k) throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY");
  return createHmac("sha256", "petrus-qr/email-change").update(k).digest();
}

type Payload = { o: string; f: string; e: string; x: number };

export function issueEmailChangeToken(ownerId: string, from: string, to: string) {
  const body = Buffer.from(
    JSON.stringify({ o: ownerId, f: from, e: to, x: Math.floor(Date.now() / 1000) + TTL_S } satisfies Payload),
  ).toString("base64url");
  return `${body}.${createHmac("sha256", key()).update(body).digest("base64url")}`;
}

export function readEmailChangeToken(token: string): Payload | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const good = createHmac("sha256", key()).update(body).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== good.length || !timingSafeEqual(given, good)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as Payload;
    return p.x > Date.now() / 1000 ? p : null;
  } catch {
    return null;
  }
}

/**
 * Cambia el correo de acceso. `expectedFrom` (opcional) evita aplicar un enlace
 * viejo si el correo ya cambió por otro lado. Avisa al correo anterior y al nuevo.
 */
export async function applyEmailChange(
  ownerId: string,
  newEmail: string,
  expectedFrom?: string,
): Promise<{ ok: true; from: string } | { ok: false; error: string }> {
  const to = newEmail.trim().toLowerCase();
  if (!EMAIL_RE.test(to)) return { ok: false, error: "El correo nuevo no es válido" };

  const db = createAdminClient();
  const { data: got, error: getErr } = await db.auth.admin.getUserById(ownerId);
  const from = got.user?.email?.toLowerCase();
  if (getErr || !from) return { ok: false, error: "No se encontró el usuario de la cuenta" };
  if (expectedFrom && expectedFrom.toLowerCase() !== from) {
    return { ok: false, error: "Este enlace ya no es válido: el correo de la cuenta cambió." };
  }
  if (from === to) return { ok: true, from };

  const { error } = await db.auth.admin.updateUserById(ownerId, { email: to, email_confirm: true });
  if (error) {
    const dup = /already|registered|exists|unique/i.test(error.message);
    return { ok: false, error: dup ? "Ese correo ya lo usa otra cuenta" : error.message };
  }

  // El correo de contacto sigue al de acceso si era el mismo (o no había).
  const { data: acc } = await db.from("accounts").select("contact_email, company, account_no").eq("owner_id", ownerId).maybeSingle();
  if (acc && (!acc.contact_email || acc.contact_email.toLowerCase() === from)) {
    await db.from("accounts").update({ contact_email: to }).eq("owner_id", ownerId);
  }

  const code = acc?.account_no ? `PQ-${acc.account_no}` : null;
  const rows: [string, string][] = [
    ...(acc?.company ? [["Cuenta", acc.company] as [string, string]] : []),
    ...(code ? [["Código de cuenta", code] as [string, string]] : []),
    ["Correo anterior", from],
    ["Correo nuevo", to],
  ];
  await Promise.all([
    sendEmail({
      to: from,
      subject: "Cambió el correo de acceso de tu cuenta Petrus QR",
      html: emailLayout({
        title: "El correo de acceso cambió",
        intro: "Desde ahora se entra a la cuenta con el correo nuevo. La cuenta, sus QR y sus planos siguen igual.",
        rows,
        outro: "Si no reconoces este cambio, responde este correo de inmediato.",
      }),
    }),
    sendEmail({
      to,
      subject: "Ahora entras a Petrus QR con este correo",
      html: emailLayout({
        title: "Tu correo de acceso quedó actualizado",
        intro: "Entra con este correo y la misma contraseña de la cuenta.",
        rows,
      }),
    }),
  ]);
  return { ok: true, from };
}
