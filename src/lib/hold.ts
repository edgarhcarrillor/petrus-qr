import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { HOLD_SECONDS } from "@/lib/billing";

/**
 * Ficha de espera del visor (cuenta morosa). El servidor la emite al abrir el
 * plano y solo entrega las hojas cuando la ficha tiene al menos HOLD_SECONDS:
 * adelantar el reloj del navegador no sirve de nada.
 *
 * La clave se deriva de la service role (secreta, ya está en Vercel).
 */
const MAX_AGE_S = 60 * 60 * 2;

function key() {
  const k = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!k) throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY");
  return createHmac("sha256", "petrus-qr/hold").update(k).digest();
}

function sign(slug: string, issued: number) {
  return createHmac("sha256", key()).update(`${slug}.${issued}`).digest("base64url");
}

export function issueHoldToken(slug: string) {
  const issued = Math.floor(Date.now() / 1000);
  return `${issued}.${sign(slug, issued)}`;
}

/** true si la ficha es de este QR y ya cumplió la espera (sin estar vencida). */
export function holdTokenReady(slug: string, token: string | null | undefined) {
  const m = /^(\d{9,12})\.([\w-]{20,100})$/.exec(token ?? "");
  if (!m) return false;
  const issued = Number(m[1]);
  const age = Math.floor(Date.now() / 1000) - issued;
  if (age < HOLD_SECONDS - 2 || age > MAX_AGE_S) return false;
  const a = Buffer.from(m[2]);
  const b = Buffer.from(sign(slug, issued));
  return a.length === b.length && timingSafeEqual(a, b);
}
