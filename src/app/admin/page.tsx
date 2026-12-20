import Link from "next/link";
import { Suspense } from "react";
import { FileText, Image as ImageIcon, Link2, Plus, Type } from "lucide-react";
import { requireAccount } from "@/lib/account";
import { KIND_LABEL, type ContentKind } from "@/lib/constants";
import { fecha } from "@/lib/format";
import { PlatformDashboard } from "./platform-dashboard";
import { IncomingTransfers, type Incoming } from "./incoming-transfers";
import { accountCode, firstName } from "@/lib/account-code";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Inicio" };

const ICON: Record<ContentKind, typeof FileText> = {
  pdf: FileText,
  image: ImageIcon,
  link: Link2,
  text: Type,
};

export default function AdminHome() {
  return (
    <Suspense fallback={<p className="text-muted">Cargando…</p>}>
      <Home />
    </Suspense>
  );
}

/** Superadmin: panel de la plataforma. Cliente: sus QR. */
async function Home() {
  const { supabase, user, account } = await requireAccount();
  if (account.is_superadmin) return <PlatformDashboard />;

  const [{ count }, incomingRes] = await Promise.all([
    supabase.from("qr_codes").select("id", { count: "exact", head: true }),
    supabase.from("qr_transfers").select("id, qr_title, from_owner").eq("to_owner", user.id).eq("status", "pendiente"),
  ]);
  const used = count ?? 0;
  const unlimited = account.max_qr >= 10000;
  const name = firstName(account.contact_name);

  // QR que otras cuentas quieren transferir a esta.
  let incoming: Incoming[] = [];
  if (incomingRes.data?.length) {
    const { data: senders } = await createAdminClient()
      .from("accounts")
      .select("owner_id, company, account_no")
      .in("owner_id", incomingRes.data.map((t) => t.from_owner));
    const by = new Map((senders ?? []).map((a) => [a.owner_id, a]));
    incoming = incomingRes.data.map((t) => ({
      id: t.id,
      title: t.qr_title,
      from: by.get(t.from_owner)?.company ?? "Otra cuenta",
      fromCode: accountCode(by.get(t.from_owner)?.account_no),
    }));
  }
  return (
    <>
      {name && <p className="mb-1 text-muted">Hola, {name}</p>}
      {incoming.length > 0 && <IncomingTransfers items={incoming} free={unlimited ? null : Math.max(0, account.max_qr - used)} />}
      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Mis QR</h1>
          <p className="text-sm text-muted">
            {account.company} · {unlimited ? `${used} planos` : `${used} de ${account.max_qr} planos`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/nuevo" className="btn btn-primary">
            <Plus size={16} /> Nuevo QR
          </Link>
        </div>
      </div>
      <QrList />
    </>
  );
}

async function QrList() {
  const { supabase, account } = await requireAccount();
  const [{ data, error }, reportsRes, jobsRes] = await Promise.all([
    supabase
      .from("qr_codes")
      .select("id, slug, title, client_label, is_active, updated_at, current:qr_versions!qr_codes_current_version_fk(kind), boards(count)")
      .order("created_at", { ascending: false }),
    supabase.from("field_reports").select("qr_id").neq("status", "solucionado").limit(10000),
    account.feat_jobs
      ? supabase.from("work_orders").select("qr_id").eq("status", "pendiente").limit(10000)
      : Promise.resolve({ data: [] as { qr_id: string | null }[] }),
  ]);
  // Lo abierto de cada QR: avisos de terreno sin solucionar y trabajos pendientes.
  const tally = (rows: { qr_id: string | null }[] | null) => {
    const m = new Map<string, number>();
    for (const r of rows ?? []) if (r.qr_id) m.set(r.qr_id, (m.get(r.qr_id) ?? 0) + 1);
    return m;
  };
  const openReports = tally(reportsRes.data);
  const pendingJobs = tally(jobsRes.data);

  if (error) return <p className="text-danger">Error al cargar: {error.message}</p>;
  if (!data?.length) {
    return (
      <div className="card p-10 text-center text-muted">
        Aún no tienes QR. Crea el primero con <strong>Nuevo QR</strong>.
      </div>
    );
  }

  // Integradoras: agrupar por cliente / instalación cuando se usa.
  const labeled = data.some((qr) => qr.client_label);
  const groups = new Map<string, typeof data>();
  for (const qr of data) {
    const key = labeled ? (qr.client_label ?? "Sin cliente asignado") : "";
    groups.set(key, [...(groups.get(key) ?? []), qr]);
  }
  const ordered = [...groups.entries()].sort(([a], [b]) =>
    a === "Sin cliente asignado" ? 1 : b === "Sin cliente asignado" ? -1 : a.localeCompare(b, "es"),
  );

  return (
    <div className="flex flex-col gap-6">
      {ordered.map(([label, rows]) => (
        <section key={label}>
          {label && (
            <h2 className="mb-2 text-sm font-semibold text-muted">
              {label} <span className="font-normal">({rows.length})</span>
            </h2>
          )}
          <ul className="card divide-y divide-line">
            {rows.map((qr) => {
              const current = (Array.isArray(qr.current) ? qr.current[0] : qr.current) as
                | { kind: ContentKind }
                | null;
              const Icon = current ? ICON[current.kind] : null;
              return (
                <li key={qr.id}>
                  <Link href={`/admin/qr/${qr.id}`} className="flex items-center gap-4 p-4 hover:bg-bg">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-bg text-brand">
                      {Icon ? <Icon size={18} /> : <span className="text-xs text-muted">—</span>}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{qr.title}</span>
                      <span className="block text-sm text-muted">
                        {current ? KIND_LABEL[current.kind] : "Sin contenido"}
                        {boardCount(qr.boards) ? ` · ${boardCount(qr.boards)} tableros` : ""} · /q/{qr.slug} · {fecha(qr.updated_at)}
                      </span>
                    </span>
                    {openReports.get(qr.id) ? (
                      <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-danger" title="Avisos de terreno abiertos">
                        {openReports.get(qr.id)} aviso{openReports.get(qr.id)! > 1 ? "s" : ""}
                      </span>
                    ) : null}
                    {pendingJobs.get(qr.id) ? (
                      <span className="rounded-full bg-warn-bg px-2 py-0.5 text-xs font-medium text-warn-fg" title="Trabajos pendientes">
                        {pendingJobs.get(qr.id)} trabajo{pendingJobs.get(qr.id)! > 1 ? "s" : ""}
                      </span>
                    ) : null}
                    {!qr.is_active && (
                      <span className="rounded-full bg-warn-bg px-2 py-0.5 text-xs text-warn-fg">Pausado</span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Conteo embebido de PostgREST: [{ count: n }]. */
function boardCount(v: unknown) {
  return Array.isArray(v) ? Number((v[0] as { count?: number } | undefined)?.count ?? 0) : 0;
}
