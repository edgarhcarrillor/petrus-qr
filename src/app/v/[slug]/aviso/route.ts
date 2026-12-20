import { createHmac } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { BUCKET, qrBaseUrl } from "@/lib/constants";
import { emailLayout, sendEmail } from "@/lib/email";
import { normSerial } from "@/lib/boards-csv";
import { getPublicQr } from "@/lib/public-qr";
import { isReportCategory, REPORT_CATEGORY_LABEL, REPORT_PHOTO_MAX_BYTES } from "@/lib/reports";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * POST /v/<slug>/aviso — un técnico deja un aviso desde el visor
 * (retroalimentación de terreno). Solo si la cuenta del dueño lo tiene
 * contratado. Campos: category, message, marquilla, page_label,
 * reporter_name, reporter_phone, photo (JPEG ya reducido en el navegador).
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/v/[slug]/aviso">) {
  const { slug } = await ctx.params;
  const found = await getPublicQr(slug);
  if (!found?.qr.is_active || !found.featFeedback || found.phase === "espera") {
    return json({ error: "Este QR no recibe avisos" }, 404);
  }

  let fd: FormData;
  try {
    fd = await request.formData();
  } catch {
    return json({ error: "Formulario inválido" }, 400);
  }
  const text = (name: string, max: number) => String(fd.get(name) ?? "").trim().slice(0, max);

  // Campo trampa: los humanos no lo ven; los bots lo llenan.
  if (text("website", 200)) return json({ ok: true }, 200);

  const category = fd.get("category");
  const message = text("message", 1000);
  if (!isReportCategory(category)) return json({ error: "Elige el tipo de aviso" }, 400);
  if (message.length < 3) return json({ error: "Describe brevemente lo que encontraste" }, 400);

  const photo = fd.get("photo");
  let jpeg: Buffer | null = null;
  if (photo instanceof File && photo.size > 0) {
    if (photo.size > REPORT_PHOTO_MAX_BYTES) return json({ error: "La foto es demasiado grande" }, 413);
    jpeg = Buffer.from(await photo.arrayBuffer());
    if (!(jpeg[0] === 0xff && jpeg[1] === 0xd8 && jpeg[2] === 0xff)) return json({ error: "La foto no es válida" }, 400);
  }

  const db = createAdminClient();
  const client = clientHash(request);

  // Límite contra abuso: 6 avisos por teléfono/IP por hora y 30 por QR por hora.
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  const [byClient, byQr] = await Promise.all([
    db.from("field_reports").select("id", { count: "exact", head: true }).eq("client_hash", client).gte("created_at", hourAgo),
    db.from("field_reports").select("id", { count: "exact", head: true }).eq("qr_id", found.qr.id).gte("created_at", hourAgo),
  ]);
  if ((byClient.count ?? 0) >= 6 || (byQr.count ?? 0) >= 30) {
    return json({ error: "Se enviaron muchos avisos seguidos. Espera un momento e intenta de nuevo." }, 429);
  }

  const marquilla = text("marquilla", 40).toUpperCase() || null;
  const boardSerial = normSerial(fd.get("board_serial")) || null;
  const pageLabel = text("page_label", 120) || null;
  // Liga el aviso al tablero de este QR con ese serial (se guardan normalizados).
  const { data: board } = boardSerial
    ? await db.from("boards").select("id").eq("qr_id", found.qr.id).eq("serial", boardSerial).maybeSingle()
    : { data: null };
  // QR con N° de serie obligatorio: solo reporta quien está frente a la placa.
  if (found.serialRequired && !board) {
    return json({ error: boardSerial ? "Ese N° de serie no corresponde a un tablero de este plano. Revísalo en la placa." : "Escribe el N° de serie de la placa del tablero" }, 400);
  }
  const reporterName = text("reporter_name", 80) || null;
  const reporterPhone = text("reporter_phone", 40) || null;

  const { data: row, error } = await db
    .from("field_reports")
    .insert({
      qr_id: found.qr.id,
      qr_title: found.qr.title,
      owner_id: found.ownerId,
      version_id: found.version?.id ?? null,
      category,
      board_serial: boardSerial,
      board_id: board?.id ?? null,
      marquilla,
      page_label: pageLabel,
      message,
      reporter_name: reporterName,
      reporter_phone: reporterPhone,
      client_hash: client,
    })
    .select("id")
    .single();
  if (error || !row) return json({ error: "No se pudo enviar el aviso. Intenta de nuevo." }, 500);

  let photoOk = true;
  if (jpeg) {
    // Dentro de la carpeta del dueño: así su sesión puede firmar la URL.
    const path = `${found.ownerId}/avisos/${row.id}.jpg`;
    const up = await db.storage.from(BUCKET).upload(path, jpeg, { contentType: "image/jpeg", upsert: true });
    photoOk = !up.error;
    if (photoOk) await db.from("field_reports").update({ photo_path: path }).eq("id", row.id);
  }

  await notifyOwner(db, found.ownerId, {
    qrTitle: found.qr.title,
    category: REPORT_CATEGORY_LABEL[category],
    boardSerial,
    marquilla,
    pageLabel,
    message,
    reporter: [reporterName, reporterPhone].filter(Boolean).join(" · ") || null,
    hasPhoto: !!jpeg && photoOk,
    base: qrBaseUrl(request.nextUrl.origin),
  });

  return json({ ok: true, photoOk }, 200);
}

async function notifyOwner(
  db: ReturnType<typeof createAdminClient>,
  ownerId: string,
  r: {
    qrTitle: string;
    category: string;
    boardSerial: string | null;
    marquilla: string | null;
    pageLabel: string | null;
    message: string;
    reporter: string | null;
    hasPhoto: boolean;
    base: string;
  },
) {
  const { data: acc } = await db.from("accounts").select("contact_email").eq("owner_id", ownerId).maybeSingle();
  let to = acc?.contact_email ?? null;
  if (!to) to = (await db.auth.admin.getUserById(ownerId)).data.user?.email ?? null;
  if (!to) return;

  const rows: [string, string][] = [
    ["Plano", r.qrTitle],
    ["Tipo", r.category],
  ];
  if (r.boardSerial) rows.push(["N° de serie del tablero", r.boardSerial]);
  if (r.marquilla) rows.push(["Marquilla", r.marquilla]);
  if (r.pageLabel) rows.push(["Hoja", r.pageLabel]);
  rows.push(["Detalle", r.message]);
  if (r.reporter) rows.push(["Técnico", r.reporter]);
  if (r.hasPhoto) rows.push(["Foto", "Adjunta (verla en el panel)"]);

  await sendEmail({
    to,
    subject: `Aviso de terreno: ${r.category}${r.marquilla ? ` en ${r.marquilla}` : ""} — ${r.qrTitle}`,
    html: emailLayout({
      title: "Un técnico dejó un aviso",
      rows,
      button: { href: `${r.base}/admin/avisos`, label: "Ver avisos" },
      outro: "Cambia su estado en el panel (Leído, En reparación, Solucionado) para llevar el seguimiento.",
    }),
  });
}

/** IP con hash (no se guarda la IP): solo sirve para el límite anti-abuso. */
function clientHash(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "0";
  const salt = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "petrus-qr";
  return createHmac("sha256", salt).update(`aviso:${ip}`).digest("hex").slice(0, 32);
}

function json(body: unknown, status: number) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
}
