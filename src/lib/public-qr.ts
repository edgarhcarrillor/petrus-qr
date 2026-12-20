import "server-only";
import { cacheLife } from "next/cache";
import { searchIndex, type PlanIndex, type SearchResult } from "@/lib/plan-index";
import { createAdminClient } from "@/lib/supabase/admin";
import { BUCKET, SIGNED_URL_TTL } from "@/lib/constants";
import { phaseOf, type Phase } from "@/lib/billing";
import { holdTokenReady } from "@/lib/hold";
import type { QrCode, QrVersion } from "@/lib/types";

const SLUG_RE = /^[A-Za-z0-9]{6,16}$/;

export type PublicQr = {
  qr: Pick<QrCode, "id" | "slug" | "title" | "is_active">;
  version: QrVersion | null;
  /** Estado de pago del dueño: "espera" = el visor hace esperar antes de mostrar. */
  phase: Phase;
  featSearch: boolean;
  /** Retroalimentación de terreno: el técnico puede dejar avisos. */
  featFeedback: boolean;
  /** Trabajos de mantenimiento: el técnico ve y cierra los pendientes del tablero. */
  featJobs: boolean;
  /** Para reportar hay que escribir el N° de serie de la placa (la lista no se muestra). */
  serialRequired: boolean;
  /** Solo servidor: nunca se pasa al navegador. */
  ownerId: string;
};

/** Lee un QR por slug saltando RLS. Devuelve null si no existe. Solo servidor. */
export async function getPublicQr(slug: string): Promise<PublicQr | null> {
  if (!SLUG_RE.test(slug)) return null;
  const db = createAdminClient();
  const { data: qr } = await db
    .from("qr_codes")
    .select("id, slug, title, is_active, current_version_id, owner_id, search_enabled, feedback_enabled, report_serial_required")
    .eq("slug", slug)
    .maybeSingle();
  if (!qr) return null;

  const [versionRes, accountRes] = await Promise.all([
    qr.current_version_id
      ? db.from("qr_versions").select("*").eq("id", qr.current_version_id).maybeSingle()
      : Promise.resolve({ data: null }),
    db.from("accounts").select("is_superadmin, paid_until, feat_search, feat_feedback, feat_jobs").eq("owner_id", qr.owner_id).maybeSingle(),
  ]);
  const version = (versionRes.data as QrVersion | null) ?? null;
  // Sin fila de cuenta no se castiga al técnico: el QR impreso sigue funcionando.
  const acc = accountRes.data;
  return {
    qr: { id: qr.id, slug: qr.slug, title: qr.title, is_active: qr.is_active },
    version,
    phase: acc ? phaseOf(acc) : "al_dia",
    // Paquete de la cuenta Y el interruptor de este QR.
    featSearch: (acc ? acc.feat_search : true) && qr.search_enabled !== false,
    featFeedback: (acc ? acc.feat_feedback : false) && qr.feedback_enabled !== false,
    featJobs: acc ? !!acc.feat_jobs : false,
    serialRequired: !!qr.report_serial_required,
    ownerId: qr.owner_id,
  };
}

/**
 * ¿Es un código retirado (QR reemplazado por estar comprometido)?
 * Con hit, cuenta el escaneo para que el dueño sepa si el código viejo se sigue usando.
 */
export async function isRetiredSlug(slug: string, hit = false): Promise<boolean> {
  if (!SLUG_RE.test(slug)) return false;
  const db = createAdminClient();
  if (hit) {
    const { data } = await db.rpc("hit_retired_slug", { p_slug: slug });
    return data === true;
  }
  const { data } = await db.from("qr_retired_slugs").select("slug").eq("slug", slug).maybeSingle();
  return !!data;
}

export type SignedPage = { url: string; width: number; height: number; name?: string };

/** URLs firmadas de vida corta para las imágenes de página. Nunca el original. */
export async function signPages(version: QrVersion): Promise<SignedPage[]> {
  if (!version.pages.length) return [];
  const db = createAdminClient();
  const { data, error } = await db.storage
    .from(BUCKET)
    .createSignedUrls(version.pages.map((p) => p.path), SIGNED_URL_TTL);
  if (error || !data) return [];
  return version.pages.flatMap((p, i) =>
    data[i]?.signedUrl ? [{ url: data[i].signedUrl, width: p.width, height: p.height, name: p.name }] : [],
  );
}

export async function logScan(qrId: string, country: string | null, userAgent: string | null) {
  const db = createAdminClient();
  await db.from("qr_scans").insert({
    qr_id: qrId,
    country: country?.slice(0, 8) ?? null,
    user_agent: userAgent?.slice(0, 300) ?? null,
  });
}

/**
 * Índice de texto de una versión. Es inmutable (cada versión tiene su propio
 * archivo), así que se cachea en el servidor sin vencimiento.
 */
async function loadIndex(path: string): Promise<PlanIndex> {
  "use cache";
  cacheLife("max");
  // Errores se lanzan (no se cachean) para reintentar en la próxima búsqueda.
  const db = createAdminClient();
  const { data, error } = await db.storage.from(BUCKET).download(path);
  if (error || !data) throw new Error(`No se pudo leer el índice: ${error?.message}`);
  const json = JSON.parse(await data.text()) as PlanIndex;
  if (json?.v !== 1 || !Array.isArray(json.pages)) throw new Error("Índice inválido");
  return json;
}

/** true si este QR puede mostrar su contenido ya (al día, o la espera cumplida). */
export function contentUnlocked(found: PublicQr, holdToken?: string | null) {
  return found.phase !== "espera" || holdTokenReady(found.qr.slug, holdToken);
}

/** Busca en el plano actual de un QR. null = QR sin buscador o inexistente. */
export async function searchPlan(slug: string, q: string, holdToken?: string | null): Promise<SearchResult | null> {
  const found = await getPublicQr(slug);
  const v = found?.version;
  if (!found?.qr.is_active || !found.featSearch || !v?.searchable || !v.index_path) return null;
  if (!contentUnlocked(found, holdToken)) return null;
  try {
    return searchIndex(await loadIndex(v.index_path), q, 120);
  } catch {
    return null;
  }
}

export type PublicJob = {
  id: string;
  board_serial: string | null;
  board_location: string | null;
  level: string;
  instructions: string | null;
  checklist: string[];
  created_at: string;
};

/** Trabajos pendientes de los tableros de este QR (del dueño actual). Solo servidor. */
export async function pendingJobs(found: PublicQr): Promise<PublicJob[]> {
  if (!found.featJobs || found.phase === "espera") return [];
  const { data } = await createAdminClient()
    .from("work_orders")
    .select("id, board_serial, board_location, level, instructions, checklist, created_at")
    .eq("qr_id", found.qr.id)
    .eq("owner_id", found.ownerId)
    .eq("status", "pendiente")
    .order("board_serial")
    .order("created_at")
    .limit(2000);
  return (data ?? []) as PublicJob[];
}

export type PublicBoard = { serial: string; name: string | null; location: string | null };

/** Tableros de este QR, para que el técnico elija en cuál está (avisos). Solo servidor. */
export async function publicBoards(found: PublicQr): Promise<PublicBoard[]> {
  const { data } = await createAdminClient()
    .from("boards")
    .select("serial, name, location")
    .eq("qr_id", found.qr.id)
    .eq("owner_id", found.ownerId)
    .order("serial")
    .limit(2000);
  return (data ?? []) as PublicBoard[];
}
