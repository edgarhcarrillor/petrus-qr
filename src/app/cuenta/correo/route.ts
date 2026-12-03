import { type NextRequest } from "next/server";
import { esc } from "@/lib/email";
import { applyEmailChange, readEmailChangeToken } from "@/lib/email-change";

/**
 * GET /cuenta/correo?t=<enlace firmado> — confirma el cambio del correo de
 * acceso que pidió el cliente en «Mi cuenta». Funciona sin sesión (el enlace
 * puede abrirse en otro dispositivo): la firma y el vencimiento lo protegen.
 */
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("t") ?? "";
  const p = readEmailChangeToken(token);
  if (!p) return page("Enlace no válido", "El enlace venció o no es válido. Pide el cambio de nuevo desde «Mi cuenta».", false);

  const r = await applyEmailChange(p.o, p.e, p.f);
  if (!r.ok) return page("No se pudo cambiar el correo", r.error, false);
  return page("Correo actualizado", `Desde ahora entras a Petrus QR con ${p.e} y tu misma contraseña.`, true);
}

function page(title: string, text: string, ok: boolean) {
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)} · Petrus QR</title></head>
<body style="margin:0;background:#f5f7fa;font-family:Arial,Helvetica,sans-serif;color:#0f1b2d">
<main style="max-width:440px;margin:12vh auto;padding:0 16px">
<div style="background:#fff;border:1px solid #dde3ea;border-radius:16px;padding:28px;text-align:center">
<img src="/brand/petrustech.png" alt="Petrus Tech" style="height:32px;margin-bottom:20px">
<h1 style="font-size:20px;margin:0 0 8px;color:${ok ? "#1b7f3b" : "#c62828"}">${esc(title)}</h1>
<p style="margin:0 0 20px;line-height:1.5;color:#5b6b80">${esc(text)}</p>
<a href="/login" style="display:inline-block;background:#0b5cad;color:#fff;text-decoration:none;font-weight:700;padding:12px 18px;border-radius:8px">Entrar a Petrus QR</a>
</div></main></body></html>`;
  return new Response(html, {
    status: ok ? 200 : 400,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
}
