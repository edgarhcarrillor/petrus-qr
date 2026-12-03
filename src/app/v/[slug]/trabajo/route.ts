import { createHmac } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { BUCKET, qrBaseUrl } from "@/lib/constants";
import { emailLayout, sendEmail } from "@/lib/email";
import {
  elapsedHours,
  formatHours,
  JOB_LEVEL_LABEL,
  JOB_PHOTO_MAX_BYTES,
  JOB_PHOTOS_MAX,
  JOB_STATUS_LABEL,
  type HoursMode,
  type JobLevel,
  type TaskState,
} from "@/lib/jobs";
import { getPublicQr } from "@/lib/public-qr";
import { createAdminClient } from "@/lib/supabase/admin";

const RESULTS = ["realizado", "parcial", "no_realizado"] as const;
type Result = (typeof RESULTS)[number];

/**
 * POST /v/<slug>/trabajo — el técnico cierra un trabajo de mantenimiento del
 * tablero desde el QR: nombre, resultado de cada tarea, fotos de antes y
 * después (JPEG ya reducidas en el teléfono) y comentario.
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/v/[slug]/trabajo">) {
  const { slug } = await ctx.params;
  const found = await getPublicQr(slug);
  if (!found?.qr.is_active || !found.featJobs || found.phase === "espera") {
    return json({ error: "Este QR no tiene trabajos" }, 404);
  }

  let fd: FormData;
  try {
    fd = await request.formData();
  } catch {
    return json({ error: "Formulario inválido (¿fotos muy pesadas?)" }, 400);
  }
  const text = (name: string, max: number) => String(fd.get(name) ?? "").trim().slice(0, max);
  if (text("website", 200)) return json({ ok: true }, 200);

  const jobId = text("job_id", 36);
  const doneBy = text("done_by", 120);
  const donePhone = text("done_phone", 40) || null;
  const result = text("result", 20) as Result;
  const comment = text("comment", 2000) || null;
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) return json({ error: "Trabajo inválido" }, 400);
  if (!doneBy) return json({ error: "Escribe tu nombre" }, 400);
  if (!RESULTS.includes(result)) return json({ error: "Indica cómo quedó el trabajo" }, 400);
  if (result !== "realizado" && !comment) return json({ error: "Cuenta qué faltó o por qué no se pudo" }, 400);

  const db = createAdminClient();
  const { data: job } = await db
    .from("work_orders")
    .select("id, owner_id, qr_id, status, checklist, level, hours_mode, created_at, qr_title, board_serial, board_location")
    .eq("id", jobId)
    .maybeSingle();
  if (!job || job.qr_id !== found.qr.id || job.owner_id !== found.ownerId) return json({ error: "Trabajo no encontrado" }, 404);
  if (job.status !== "pendiente") return json({ error: "Este trabajo ya fue cerrado" }, 409);

  // Resultado de cada tarea (task_0, task_1… en el orden de la lista).
  const checklist = (job.checklist ?? []) as string[];
  const results = checklist.map((task, i) => {
    const v = text(`task_${i}`, 20);
    const state: TaskState = v === "hecho" || v === "no_aplica" ? v : "pendiente";
    return { task, state };
  });
  if (result === "realizado" && results.some((r) => r.state === "pendiente")) {
    return json({ error: "Hay tareas sin marcar. Márcalas o elige «Realizado parcial»." }, 400);
  }

  const before = await photos(fd, "before");
  const after = await photos(fd, "after");
  if ("error" in before) return json({ error: before.error }, 400);
  if ("error" in after) return json({ error: after.error }, 400);
  if (!before.list.length) return json({ error: "Agrega al menos una foto de cómo estaba (antes)" }, 400);
  if (result !== "no_realizado" && !after.list.length) return json({ error: "Agrega al menos una foto de cómo quedó (después)" }, 400);

  // Límite anti-abuso: 10 cierres por teléfono/IP por hora.
  const client = clientHash(request);
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  const { count } = await db
    .from("work_orders")
    .select("id", { count: "exact", head: true })
    .eq("client_hash", client)
    .gte("closed_at", hourAgo);
  if ((count ?? 0) >= 10) return json({ error: "Demasiados cierres seguidos. Espera un momento." }, 429);

  // Sube las fotos (en la carpeta del dueño, para que su sesión pueda verlas).
  const storage = db.storage.from(BUCKET);
  const stamp = Date.now();
  const uploaded: string[] = [];
  const upload = async (list: Buffer[], tag: string) => {
    const out: string[] = [];
    for (let i = 0; i < list.length; i++) {
      const path = `${job.owner_id}/trabajos/${job.id}/${tag}-${stamp}-${i + 1}.jpg`;
      const { error } = await storage.upload(path, list[i], { contentType: "image/jpeg" });
      if (error) throw new Error(error.message);
      uploaded.push(path);
      out.push(path);
    }
    return out;
  };
  let beforePaths: string[], afterPaths: string[];
  try {
    beforePaths = await upload(before.list, "antes");
    afterPaths = await upload(after.list, "despues");
  } catch {
    if (uploaded.length) await storage.remove(uploaded);
    return json({ error: "No se pudieron subir las fotos. Intenta de nuevo." }, 500);
  }

  // Cierra solo si sigue pendiente (dos técnicos a la vez: gana el primero).
  const closedAt = new Date().toISOString();
  const { data: closed, error } = await db
    .from("work_orders")
    .update({
      status: result,
      closed_at: closedAt,
      done_by: doneBy,
      done_phone: donePhone,
      results,
      tech_comment: comment,
      before_photos: beforePaths,
      after_photos: afterPaths,
      client_hash: client,
    })
    .eq("id", job.id)
    .eq("status", "pendiente")
    .select("id");
  if (error || !closed?.length) {
    await storage.remove(uploaded);
    return json({ error: error ? "No se pudo guardar. Intenta de nuevo." : "Este trabajo ya fue cerrado" }, error ? 500 : 409);
  }

  await notifyOwner(db, job.owner_id, {
    jobId: job.id,
    board: [job.board_serial, job.qr_title].filter(Boolean).join(" · ") || "Tablero",
    location: job.board_location,
    level: JOB_LEVEL_LABEL[job.level as JobLevel],
    status: JOB_STATUS_LABEL[result],
    doneBy: [doneBy, donePhone].filter(Boolean).join(" · "),
    hours: formatHours(elapsedHours(job.created_at, closedAt, job.hours_mode as HoursMode)),
    comment,
    base: qrBaseUrl(request.nextUrl.origin),
  });

  return json({ ok: true }, 200);
}

/** Fotos de un campo: máximo JOB_PHOTOS_MAX, cada una JPEG y bajo el límite de peso. */
async function photos(fd: FormData, name: "before" | "after"): Promise<{ list: Buffer[] } | { error: string }> {
  const label = name === "before" ? "antes" : "después";
  const files = fd.getAll(name).filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > JOB_PHOTOS_MAX) return { error: `Máximo ${JOB_PHOTOS_MAX} fotos de ${label}` };
  const list: Buffer[] = [];
  for (const f of files) {
    if (f.size > JOB_PHOTO_MAX_BYTES) return { error: `Una foto de ${label} es demasiado pesada` };
    const b = Buffer.from(await f.arrayBuffer());
    if (!(b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)) return { error: `Una foto de ${label} no es válida` };
    list.push(b);
  }
  return { list };
}

async function notifyOwner(
  db: ReturnType<typeof createAdminClient>,
  ownerId: string,
  j: { jobId: string; board: string; location: string | null; level: string; status: string; doneBy: string; hours: string; comment: string | null; base: string },
) {
  const { data: acc } = await db.from("accounts").select("contact_email").eq("owner_id", ownerId).maybeSingle();
  const to = acc?.contact_email ?? (await db.auth.admin.getUserById(ownerId)).data.user?.email;
  if (!to) return;
  const rows: [string, string][] = [
    ["Tablero", j.board],
    ...(j.location ? [["Ubicación", j.location] as [string, string]] : []),
    ["Trabajo", j.level],
    ["Resultado", j.status],
    ["Atendido por", j.doneBy],
    ["Tiempo de atención", j.hours],
    ...(j.comment ? [["Comentario", j.comment] as [string, string]] : []),
  ];
  await sendEmail({
    to,
    subject: `Trabajo ${j.status.toLowerCase()}: ${j.board}`,
    html: emailLayout({
      title: `Trabajo ${j.status.toLowerCase()} en ${j.board}`,
      rows,
      button: { href: `${j.base}/admin/trabajos/${j.jobId}`, label: "Ver fotos y detalle" },
    }),
  });
}

function clientHash(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "0";
  return createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "petrus-qr").update(`trabajo:${ip}`).digest("hex").slice(0, 32);
}

function json(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}
