import { NextResponse } from "next/server";
import { qrBaseUrl } from "@/lib/constants";
import { elapsedHours, HOURS_MODE_LABEL, JOB_LEVEL_LABEL, JOB_STATUS_LABEL, NOT_DONE_STATUSES, type WorkOrder } from "@/lib/jobs";
import { createClient } from "@/lib/supabase/server";
import { jobFilters } from "../filters";
import { areaScope, loadStructure, NO_MATCH, qrIdsInScope } from "@/lib/structure";

const fmt = new Intl.DateTimeFormat("es-CL", { dateStyle: "short", timeStyle: "short", timeZone: "America/Santiago" });

/**
 * GET /admin/trabajos/exportar — CSV (se abre en Excel) con los trabajos no
 * realizados (pendientes, parciales y no realizados), para el jefe de
 * mantenimiento. Separador «;» y BOM para que Excel en español lo lea bien.
 */
export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.redirect(new URL("/login", request.url));

  const { data: acc } = await supabase.from("accounts").select("feat_jobs, company").eq("owner_id", auth.user.id).maybeSingle();
  if (!acc?.feat_jobs) return new NextResponse("Tu paquete no incluye trabajos de mantenimiento", { status: 403 });

  // RLS: solo los trabajos de esta cuenta. Respeta los filtros del panel (tipo, tablero, nivel).
  const f = jobFilters(new URL(request.url).searchParams);
  let query = supabase.from("work_orders").select("*").in("status", NOT_DONE_STATUSES).order("qr_title").order("board_serial");
  if (f.qr) query = query.eq("qr_id", f.qr);
  const scope = f.ubic ? areaScope(await loadStructure(supabase), f.ubic) : null;
  const scopeQrs = await qrIdsInScope(supabase, scope?.areaIds);
  if (scopeQrs) query = query.in("qr_id", scopeQrs.length ? scopeQrs : NO_MATCH);
  if (f.tablero) query = query.eq("board_id", f.tablero);
  if (f.nivel) query = query.eq("level", f.nivel);
  const { data } = await query.limit(5000);
  const jobs = (data ?? []) as WorkOrder[];

  const { data: qrs } = await supabase.from("qr_codes").select("id, slug, client_label");
  const qrById = new Map((qrs ?? []).map((q) => [q.id, q]));
  const base = qrBaseUrl(new URL(request.url).origin);
  const now = new Date();

  const header = [
    "Serial tablero",
    "Tipo de tablero (QR)",
    "Ubicación",
    "Operación › sitio › sector",
    "Nivel",
    "Estado",
    "Creado",
    "Horario",
    "Horas sin realizar",
    "Tareas",
    "Pendientes según técnico",
    "Instrucciones",
    "Comentario del técnico",
    "Enlace al plano",
  ];
  const lines = jobs.map((j) => {
    const q = j.qr_id ? qrById.get(j.qr_id) : undefined;
    const pendingTasks = (j.results ?? []).filter((r) => r.state === "pendiente").map((r) => r.task);
    return [
      j.board_serial ?? "",
      j.qr_title ?? "",
      j.board_location ?? "",
      q?.client_label ?? "",
      JOB_LEVEL_LABEL[j.level],
      JOB_STATUS_LABEL[j.status],
      fmt.format(new Date(j.created_at)),
      HOURS_MODE_LABEL[j.hours_mode],
      elapsedHours(j.created_at, now, j.hours_mode).toFixed(1).replace(".", ","),
      j.checklist.join(" | "),
      pendingTasks.join(" | "),
      j.instructions ?? "",
      j.tech_comment ?? "",
      q ? `${base}/v/${q.slug}` : "",
    ];
  });

  const csv = "﻿" + [header, ...lines].map((r) => r.map(cell).join(";")).join("\r\n");
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(now);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="trabajos-no-realizados-${day}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

/** Celda CSV segura: comillas escapadas y sin fórmulas (=, +, -, @) que Excel ejecutaría. */
function cell(v: string) {
  const s = /^[=+\-@]/.test(v) ? `'${v}` : v;
  return `"${s.replace(/"/g, '""').replace(/\r?\n/g, " ")}"`;
}
