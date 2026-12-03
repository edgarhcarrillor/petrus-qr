import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireAccount } from "@/lib/account";
import { getOwnerLogo } from "@/lib/brand";
import { daysAgoIso } from "@/lib/format";
import type { QrCode, QrVersion } from "@/lib/types";
import { ContentEditor } from "./content-editor";
import { QrCard } from "./qr-card";
import { Settings } from "./settings";
import { TransferCard } from "./transfer-card";
import { accountCode } from "@/lib/account-code";
import { fechaCorta } from "@/lib/billing";
import { createAdminClient } from "@/lib/supabase/admin";
import { VersionList } from "./version-list";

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
  const [qrRes, versionsRes, totalRes, monthRes, logo, transferRes] = await Promise.all([
    supabase.from("qr_codes").select("*").eq("id", id).maybeSingle(),
    supabase.from("qr_versions").select("*").eq("qr_id", id).order("created_at", { ascending: false }),
    supabase.from("qr_scans").select("id", { count: "exact", head: true }).eq("qr_id", id),
    supabase.from("qr_scans").select("id", { count: "exact", head: true }).eq("qr_id", id).gte("scanned_at", since),
    account.feat_logo ? getOwnerLogo(supabase, user.id) : Promise.resolve(null),
    supabase.from("qr_transfers").select("id, to_owner, created_at").eq("qr_id", id).eq("status", "pendiente").maybeSingle(),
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
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <ContentEditor qrId={qr.id} ownerId={user.id} readOnly={!account.editable} featSearch={account.feat_search} />
          <div className="card">
            <h2 className="border-b border-line p-5 font-semibold">Historial</h2>
            <VersionList qrId={qr.id} currentId={qr.current_version_id} versions={versions} />
          </div>
          <Settings qrId={qr.id} title={qr.title} description={qr.description} clientLabel={qr.client_label}
            boardSerial={qr.board_serial}
            boardLocation={qr.board_location}
            showLogo={qr.show_logo}
            hasLogo={!!logo}
            featLogo={account.feat_logo}
            featSearch={account.feat_search}
            featFeedback={account.feat_feedback}
            searchEnabled={qr.search_enabled ?? true}
            feedbackEnabled={qr.feedback_enabled ?? true}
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
