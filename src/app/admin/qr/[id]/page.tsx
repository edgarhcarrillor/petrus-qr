import Link from "next/link";
import { OPEN_REPORT_STATUSES } from "@/lib/reports";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireAccount } from "@/lib/account";
import { getOwnerLogo } from "@/lib/brand";
import { daysAgoIso } from "@/lib/format";
import type { QrCode, QrVersion } from "@/lib/types";
import { CurrentContent } from "./current-content";
import { SecurityCard, type RetiredCode } from "./security-card";
import { QrCard } from "./qr-card";
import { Settings } from "./settings";
import { TransferCard } from "./transfer-card";
import { accountCode } from "@/lib/account-code";
import { fechaCorta } from "@/lib/billing";
import { createAdminClient } from "@/lib/supabase/admin";
import { VersionList } from "./version-list";
import { boardsUnlimited } from "@/lib/boards";
import { loadStructure } from "@/lib/structure";

export const metadata = { title: "QR" };

export default function QrPage(props: PageProps<"/admin/qr/[id]">) {
  return (
    <>
      <Link href="/admin" className="text-sm text-muted hover:underline">
        ← Mis QR
      </Link>
      <Suspense fallback={<p className="mt-4 text-muted">Cargando…</p>}>
        <QrDetail params={props.params} />
      </Suspense>
    </>
  );
}

async function QrDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, user, account } = await requireAccount();

  const since = daysAgoIso(30);
  const dayAgo = daysAgoIso(1);
  const [qrRes, versionsRes, totalRes, monthRes, logo, transferRes, boardsRes, reportsRes, jobsRes, structure, retiredRes, recentRes] = await Promise.all([
    supabase.from("qr_codes").select("*").eq("id", id).maybeSingle(),
    supabase.from("qr_versions").select("*").eq("qr_id", id).order("created_at", { ascending: false }),
    supabase.from("qr_scans").select("id", { count: "exact", head: true }).eq("qr_id", id),
    supabase.from("qr_scans").select("id", { count: "exact", head: true }).eq("qr_id", id).gte("scanned_at", since),
    account.feat_logo ? getOwnerLogo(supabase, user.id) : Promise.resolve(null),
    supabase.from("qr_transfers").select("id, to_owner, created_at").eq("qr_id", id).eq("status", "pendiente").maybeSingle(),
    supabase.from("boards").select("id", { count: "exact", head: true }).eq("qr_id", id),
    supabase.from("field_reports").select("id", { count: "exact", head: true }).eq("qr_id", id).in("status", OPEN_REPORT_STATUSES),
    account.feat_jobs
      ? supabase.from("work_orders").select("id", { count: "exact", head: true }).eq("qr_id", id).eq("status", "pendiente")
      : Promise.resolve({ count: null }),
    loadStructure(supabase),
    supabase.from("qr_retired_slugs").select("slug, retired_at, hits, last_hit_at").eq("qr_id", id).order("retired_at", { ascending: false }),
    supabase.from("field_reports").select("id", { count: "exact", head: true }).eq("qr_id", id).gte("created_at", dayAgo).neq("status", "spam"),
  ]);
  // Transferencia pendiente: nombre y código de la cuenta destino (la eligió el dueño).
  let pendingTransfer = null;
  if (transferRes.data) {
    const { data: to } = await createAdminClient()
      .from("accounts")
      .select("company, account_no")
      .eq("owner_id", transferRes.data.to_owner)
      .maybeSingle();
    pendingTransfer = {
      id: transferRes.data.id,
      company: to?.company ?? "otra cuenta",
      code: accountCode(to?.account_no),
      since: fechaCorta(transferRes.data.created_at.slice(0, 10)),
    };
  }
  const qr = qrRes.data as QrCode | null;
  if (!qr) notFound();
  const versions = (versionsRes.data ?? []) as QrVersion[];

  return (
    <div className="mt-2">
      <h1 className="mb-1 text-2xl font-semibold">{qr.title}</h1>
      {qr.client_label && <p className="text-sm font-medium text-brand">{qr.client_label}</p>}
      {qr.description && <p className="mb-6 text-muted">{qr.description}</p>}

      <div className="mt-6 grid gap-6 lg:grid-cols-[18rem_1fr]">
        <div className="flex flex-col gap-6">
          <QrCard slug={qr.slug} title={qr.title} logo={qr.show_logo ? logo : null} />
          <div className="card grid grid-cols-2 divide-x divide-line text-center">
            <div className="p-4">
              <p className="text-2xl font-semibold">{totalRes.count ?? 0}</p>
              <p className="text-xs text-muted">escaneos totales</p>
            </div>
            <div className="p-4">
              <p className="text-2xl font-semibold">{monthRes.count ?? 0}</p>
              <p className="text-xs text-muted">últimos 30 días</p>
            </div>
          </div>
          <BoardsCard qrId={qr.id} count={boardsRes.count ?? 0} perQr={account.boards_per_qr} />
          <ActivityCard
            qrId={qr.id}
            openReports={reportsRes.count ?? 0}
            pendingJobs={account.feat_jobs ? (jobsRes.count ?? 0) : null}
          />
          <SecurityCard
            qrId={qr.id}
            recentReports={recentRes.count ?? 0}
            retired={(retiredRes.data ?? []) as RetiredCode[]}
            readOnly={!account.editable}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <CurrentContent
            qrId={qr.id}
            slug={qr.slug}
            ownerId={user.id}
            title={qr.title}
            version={versions.find((v) => v.id === qr.current_version_id) ?? null}
            readOnly={!account.editable}
            featSearch={account.feat_search}
          />
          <div className="card">
            <h2 className="border-b border-line p-5 font-semibold">Historial</h2>
            <VersionList qrId={qr.id} currentId={qr.current_version_id} versions={versions} />
          </div>
          <Settings key={qr.title} qrId={qr.id} title={qr.title} description={qr.description} areaId={qr.area_id}
            structure={structure}
            showLogo={qr.show_logo}
            hasLogo={!!logo}
            featLogo={account.feat_logo}
            featSearch={account.feat_search}
            featFeedback={account.feat_feedback}
            searchEnabled={qr.search_enabled ?? true}
            feedbackEnabled={qr.feedback_enabled ?? true}
            serialRequired={qr.report_serial_required ?? false}
            readOnly={!account.editable}
            isActive={qr.is_active}
          />
          {!account.is_superadmin && (
            <TransferCard qrId={qr.id} title={qr.title} pending={pendingTransfer} readOnly={!account.editable} />
          )}
        </div>
      </div>
    </div>
  );
}

/** Tableros físicos que comparten este QR (un QR = un tipo de tablero). */
function BoardsCard({ qrId, count, perQr }: { qrId: string; count: number; perQr: number }) {
  return (
    <Link href={`/admin/qr/${qrId}/tableros`} className="card flex flex-col gap-1 p-4 hover:bg-bg">
      <span className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">Tableros</span>
        <span className="text-sm text-muted">
          {count}
          {boardsUnlimited(perQr) ? "" : ` de ${perQr}`}
        </span>
      </span>
      <span className="text-sm text-muted">
        {count
          ? "Seriales y ubicaciones de los tableros que usan este plano. Ver, agregar o importar CSV →"
          : "Carga los seriales de los tableros que usan este plano (a mano o con un CSV) →"}
      </span>
    </Link>
  );
}

/** Lo que cuelga de este QR: avisos de terreno abiertos y trabajos pendientes. */
function ActivityCard({ qrId, openReports, pendingJobs }: { qrId: string; openReports: number; pendingJobs: number | null }) {
  return (
    <div className="card divide-y divide-line">
      <Link href={`/admin/avisos?qr=${qrId}`} className="flex items-baseline justify-between gap-2 p-4 hover:bg-bg">
        <span className="font-semibold">Avisos de terreno</span>
        <span className={`text-sm ${openReports ? "font-medium text-danger" : "text-muted"}`}>
          {openReports} abierto{openReports === 1 ? "" : "s"} →
        </span>
      </Link>
      {pendingJobs !== null && (
        <div className="flex flex-col gap-2 p-4">
          <Link href={`/admin/trabajos?qr=${qrId}`} className="flex items-baseline justify-between gap-2 hover:underline">
            <span className="font-semibold">Trabajos</span>
            <span className={`text-sm ${pendingJobs ? "font-medium text-warn-fg" : "text-muted"}`}>
              {pendingJobs} pendiente{pendingJobs === 1 ? "" : "s"} →
            </span>
          </Link>
          <Link href={`/admin/trabajos/nuevo?qr=${qrId}`} className="text-sm text-brand underline">
            + Nuevo trabajo para este QR
          </Link>
        </div>
      )}
    </div>
  );
}
