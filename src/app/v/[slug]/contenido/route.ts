import { NextResponse, type NextRequest } from "next/server";
import { contentUnlocked, getPublicQr, signPages } from "@/lib/public-qr";

/**
 * GET /v/<slug>/contenido?t=<ficha> — contenido del QR cuando la cuenta del
 * dueño está morosa. Solo responde si la ficha de espera ya cumplió el tiempo.
 * Devuelve lo mismo que el visor normal: imágenes firmadas, nunca el original.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/v/[slug]/contenido">) {
  const { slug } = await ctx.params;
  const found = await getPublicQr(slug);
  if (!found?.qr.is_active || !found.version) return json({ error: "No disponible" }, 404);
  if (!contentUnlocked(found, request.nextUrl.searchParams.get("t"))) {
    return json({ error: "Aún no termina la espera" }, 425);
  }

  const v = found.version;
  if (v.kind === "link") return json({ kind: "link", linkUrl: v.link_url }, 200);
  if (v.kind === "text") return json({ kind: "text", body: v.body }, 200);
  const pages = await signPages(v);
  if (!pages.length) return json({ error: "No se pudo cargar el contenido" }, 500);
  return json({ kind: v.kind, pages, searchable: v.kind === "pdf" && v.searchable && found.featSearch }, 200);
}

function json(body: unknown, status: number) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
}
