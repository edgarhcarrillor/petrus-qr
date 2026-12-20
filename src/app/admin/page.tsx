import Link from "next/link";
import { OPEN_REPORT_STATUSES } from "@/lib/reports";
import { Suspense } from "react";
import { FileText, Image as ImageIcon, Link2, Network, Plus, Type } from "lucide-react";
import { AreaIcon } from "@/components/area-icon";
import { AREA_KIND_LABEL, areaScope, loadStructure, type AreaKind } from "@/lib/structure";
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

type SP = Promise<Record<string, string | string[] | undefined>>;

export default function AdminHome(props: PageProps<"/admin">) {
  return (
    <Suspense fallback={<p className="text-muted">Cargando…</p>}>
      <Home searchParams={props.searchParams} />
    </Suspense>
  );
}

/** Superadmin: panel de la plataforma. Cliente: sus QR. */
async function Home({ searchParams }: { searchParams: SP }) {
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
          <Link href="/admin/estructura" className="btn">
            <Network size={16} /> Estructura
          </Link>
          <Link href="/admin/nuevo" className="btn btn-primary">
            <Plus size={16} /> Nuevo QR
          </Link>
        </div>
      </div>
      <QrList searchParams={searchParams} />
    </>
  );
}

type QrRowData = {
  id: string;
  slug: string;
  title: string;
  client_label: string | null;
  area_id: string | null;
  is_active: boolean;
  updated_at: string;
  current: unknown;
  boards: unknown;
};
type Tally = Map<string, number>;

async function QrList({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const { supabase, account } = await requireAccount();
  const [{ data, error }, reportsRes, jobsRes, structure] = await Promise.all([
    supabase
      .from("qr_codes")
      .select("id, slug, title, client_label, area_id, is_active, updated_at, current:qr_versions!qr_codes_current_version_fk(kind), boards(count)")
      .order("title"),
    supabase.from("field_reports").select("qr_id").in("status", OPEN_REPORT_STATUSES).limit(10000),
    account.feat_jobs
      ? supabase.from("work_orders").select("qr_id").eq("status", "pendiente").limit(10000)
      : Promise.resolve({ data: [] as { qr_id: string | null }[] }),
    loadStructure(supabase),
  ]);
  // Lo abierto de cada QR: avisos de terreno sin solucionar y trabajos pendientes.
  const tally = (rows: { qr_id: string | null }[] | null) => {
    const m: Tally = new Map();
    for (const r of rows ?? []) if (r.qr_id) m.set(r.qr_id, (m.get(r.qr_id) ?? 0) + 1);
    return m;
  };
  const reports = tally(reportsRes.data);
  const jobs = tally(jobsRes.data);

  if (error) return <p className="text-danger">Error al cargar: {error.message}</p>;
  const qrs = (data ?? []) as QrRowData[];
  const scope = areaScope(structure, sp.ubic);

  // Sin estructura: lista simple (agrupada por la etiqueta antigua si la hay).
  if (!structure.some((o) => o.sites.length)) {
    if (!qrs.length) {
      return (
        <div className="card p-10 text-center text-muted">
          Aún no tienes QR. Primero arma tu{" "}
          <Link href="/admin/estructura" className="text-brand underline">
            estructura
          </Link>{" "}
          (operación, minas, plantas) y luego crea los QR con <strong>Nuevo QR</strong>.
        </div>
      );
    }
    return <QrCards rows={qrs} reports={reports} jobs={jobs} />;
  }

  const byArea = new Map<string, QrRowData[]>();
  for (const q of qrs) if (q.area_id) byArea.set(q.area_id, [...(byArea.get(q.area_id) ?? []), q]);
  const unplaced = qrs.filter((q) => !q.area_id);
  const inScope = (id: string) => !scope || scope.areaIds.includes(id);
  const sum = (ids: string[], m: Tally) => ids.flatMap((id) => byArea.get(id) ?? []).reduce((n, q) => n + (m.get(q.id) ?? 0), 0);
  const count = (ids: string[]) => ids.reduce((n, id) => n + (byArea.get(id)?.length ?? 0), 0);

  return (
    <div className="flex flex-col gap-8">
      {scope && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          Mostrando <span className="rounded-full bg-brand/10 px-3 py-1 font-medium text-brand">{scope.label}</span>
          <Link href="/admin" className="text-muted underline">
            ver todo
          </Link>
        </p>
      )}

      {structure.map((op) => {
        const sites = op.sites.filter((s) => inScope(s.id) || s.sectors.some((x) => inScope(x.id)));
        if (!sites.length) return null;
        const ids = op.sites.flatMap((s) => [s.id, ...s.sectors.map((x) => x.id)]);
        return (
          <section key={op.id} className="flex flex-col gap-4">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line pb-2">
              <Link href={`/admin?ubic=op:${op.id}`} className="text-lg font-semibold hover:underline">
                {op.name}
              </Link>
              <Counts qrs={count(ids)} reports={sum(ids, reports)} jobs={sum(ids, jobs)} />
            </div>
            {sites.map((site) => {
              const siteIds = [site.id, ...site.sectors.map((x) => x.id)];
              const sectors = site.sectors.filter((x) => inScope(x.id) || inScope(site.id));
              return (
                <div key={site.id} className="flex flex-col gap-2">
                  <PlaceHeader
                    href={`/admin?ubic=area:${site.id}`}
                    newHref={`/admin/nuevo?area=${site.id}`}
                    kind={site.kind}
                    name={site.name}
                    qrs={count(siteIds)}
                    reports={sum(siteIds, reports)}
                    jobs={sum(siteIds, jobs)}
                  />
                  {inScope(site.id) && (byArea.get(site.id)?.length ?? 0) > 0 && (
                    <QrCards rows={byArea.get(site.id)!} reports={reports} jobs={jobs} />
                  )}
                  {sectors.map((x) => (
                    <div key={x.id} className="ml-4 flex flex-col gap-2 border-l-2 border-line pl-4 sm:ml-6">
                      <PlaceHeader
                        href={`/admin?ubic=area:${x.id}`}
                        newHref={`/admin/nuevo?area=${x.id}`}
                        kind={x.kind}
                        name={x.name}
                        qrs={count([x.id])}
                        reports={sum([x.id], reports)}
                        jobs={sum([x.id], jobs)}
                        small
                      />
                      {(byArea.get(x.id)?.length ?? 0) > 0 ? (
                        <QrCards rows={byArea.get(x.id)!} reports={reports} jobs={jobs} />
                      ) : (
                        <p className="text-sm text-muted">Sin QR.</p>
                      )}
                    </div>
                  ))}
                  {!site.sectors.length && !(byArea.get(site.id)?.length ?? 0) && <p className="text-sm text-muted">Sin QR.</p>}
                </div>
              );
            })}
          </section>
        );
      })}

      {!scope && unplaced.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="border-b border-line pb-2 text-lg font-semibold text-muted">
            Sin ubicación <span className="text-sm font-normal">({unplaced.length}) · asígnales sitio o sector en «Datos del QR»</span>
          </h2>
          <QrCards rows={unplaced} reports={reports} jobs={jobs} />
        </section>
      )}
    </div>
  );
}

function Counts({ qrs, reports, jobs }: { qrs: number; reports: number; jobs: number }) {
  return (
    <span className="flex flex-wrap items-center gap-2 text-xs">
      <span className="text-muted">{qrs} QR</span>
      {reports > 0 && <span className="rounded-full bg-red-50 px-2 py-0.5 font-medium text-danger">{reports} aviso{reports > 1 ? "s" : ""}</span>}
      {jobs > 0 && <span className="rounded-full bg-warn-bg px-2 py-0.5 font-medium text-warn-fg">{jobs} trabajo{jobs > 1 ? "s" : ""}</span>}
    </span>
  );
}

function PlaceHeader({
  href,
  newHref,
  kind,
  name,
  qrs,
  reports,
  jobs,
  small,
}: {
  href: string;
  newHref: string;
  kind: AreaKind;
  name: string;
  qrs: number;
  reports: number;
  jobs: number;
  small?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Link href={href} className={`flex items-center gap-2 hover:underline ${small ? "text-sm font-medium" : "font-semibold"}`}>
        <span className="text-brand">
          <AreaIcon kind={kind} size={small ? 14 : 16} />
        </span>
        {name}
        <span className="text-xs font-normal text-muted">{AREA_KIND_LABEL[kind]}</span>
      </Link>
      <Counts qrs={qrs} reports={reports} jobs={jobs} />
      <Link href={newHref} className="ml-auto inline-flex items-center gap-1 text-xs text-brand hover:underline">
        <Plus size={13} /> Nuevo QR aquí
      </Link>
    </div>
  );
}

function QrCards({ rows, reports, jobs }: { rows: QrRowData[]; reports: Tally; jobs: Tally }) {
  return (
    <ul className="card divide-y divide-line">
      {rows.map((qr) => {
        const current = (Array.isArray(qr.current) ? qr.current[0] : qr.current) as { kind: ContentKind } | null;
        const Icon = current ? ICON[current.kind] : null;
        const r = reports.get(qr.id) ?? 0;
        const j = jobs.get(qr.id) ?? 0;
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
                  {!qr.area_id && qr.client_label ? ` · ${qr.client_label}` : ""}
                </span>
              </span>
              {r > 0 && (
                <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-danger" title="Avisos de terreno abiertos">
                  {r} aviso{r > 1 ? "s" : ""}
                </span>
              )}
              {j > 0 && (
                <span className="rounded-full bg-warn-bg px-2 py-0.5 text-xs font-medium text-warn-fg" title="Trabajos pendientes">
                  {j} trabajo{j > 1 ? "s" : ""}
                </span>
              )}
              {!qr.is_active && <span className="rounded-full bg-warn-bg px-2 py-0.5 text-xs text-warn-fg">Pausado</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Conteo embebido de PostgREST: [{ count: n }]. */
function boardCount(v: unknown) {
  return Array.isArray(v) ? Number((v[0] as { count?: number } | undefined)?.count ?? 0) : 0;
}
