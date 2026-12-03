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
  /** Datos del tablero (si se cargaron en la configuración del QR). */
  board: { serial: string | null; location: string | null };
  /** Solo servidor: nunca se pasa al navegador. */
  ownerId: string;
};

/** Lee un QR por slug saltando RLS. Devuelve null si no existe. Solo servidor. */
export async function getPublicQr(slug: string): Promise<PublicQr | null> {
  if (!SLUG_RE.test(slug)) return null;
  const db = createAdminClient();
  const { data: qr } = await db
    .from("qr_codes")
    .select("id, slug, title, is_active, current_version_id, owner_id, search_enabled, feedback_enabled, board_serial, board_location")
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
    board: { serial: qr.board_serial ?? null, location: qr.board_location ?? null },
    ownerId: qr.owner_id,
  };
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
  level: string;
  instructions: string | null;
  checklist: string[];
  created_at: string;
};

/** Trabajos pendientes de este tablero (del dueño actual del QR). Solo servidor. */
export async function pendingJobs(found: PublicQr): Promise<PublicJob[]> {
  if (!found.featJobs || found.phase === "espera") return [];
  const { data } = await createAdminClient()
    .from("work_orders")
    .select("id, level, instructions, checklist, created_at")
    .eq("qr_id", found.qr.id)
    .eq("owner_id", found.ownerId)
    .eq("status", "pendiente")
    .order("created_at");
  return (data ?? []) as PublicJob[];
}
