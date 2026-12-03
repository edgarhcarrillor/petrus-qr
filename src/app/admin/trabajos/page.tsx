import Link from "next/link";
import { Suspense } from "react";
import { Download, Plus } from "lucide-react";
import { requireAccount } from "@/lib/account";
import { fecha } from "@/lib/format";
import {
  elapsedHours,
  formatHours,
  HOURS_MODE_LABEL,
  JOB_LEVEL_LABEL,
  JOB_STATUS_LABEL,
  type JobStatus,
  type WorkOrder,
} from "@/lib/jobs";

export const metadata = { title: "Trabajos" };

const TABS = [
  { key: "pendientes", label: "Pendientes" },
  { key: "cerrados", label: "Cerrados" },
  { key: "todos", label: "Todos" },
] as const;
type Tab = (typeof TABS)[number]["key"];

const TONE: Record<JobStatus, string> = {
  pendiente: "bg-warn-bg text-warn-fg",
  realizado: "bg-green-50 text-ok",
  parcial: "bg-amber-100 text-amber-800",
  no_realizado: "bg-red-50 text-danger",
  cancelado: "bg-bg text-muted",
};

export default function TrabajosPage(props: PageProps<"/admin/trabajos">) {
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Trabajos de mantenimiento</h1>
          <p className="text-sm text-muted">Lo que asignas a cada tablero y lo que reportan los técnicos al cerrarlo.</p>
        </div>
        <div className="flex gap-2">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- descarga de archivo, no navegación */}
          <a href="/admin/trabajos/exportar" className="btn" download>
            <Download size={16} /> Exportar no realizados
          </a>
          <Link href="/admin/trabajos/nuevo" className="btn btn-primary">
            <Plus size={16} /> Nuevo trabajo
          </Link>
        </div>
      </div>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <List searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function List({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const tab: Tab = TABS.some((t) => t.key === sp.estado) ? (sp.estado as Tab) : "pendientes";
  const { supabase, account } = await requireAccount();

  if (!account.feat_jobs) {
    return (
      <p className="rounded-xl bg-warn-bg px-4 py-3 text-sm text-warn-fg">
        Tu paquete no incluye <strong>trabajos de mantenimiento</strong>.{" "}
        <Link href="/admin/cuenta" className="font-medium underline">
          Agrégalo desde Mi cuenta
        </Link>
        .
      </p>
    );
  }

  const { data, error } = await supabase
    .from("work_orders")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) return <p className="text-danger">Error al cargar: {error.message}</p>;
  const all = (data ?? []) as WorkOrder[];
  const now = new Date();

  // Indicadores de los últimos 30 días (sin cancelados).
  const since = now.getTime() - 30 * 86_400_000;
  const recent = all.filter((j) => j.status !== "cancelado" && new Date(j.created_at).getTime() >= since);
  const done = recent.filter((j) => j.status === "realizado");
  const pending = all.filter((j) => j.status === "pendiente");
  const avg = done.length
    ? done.reduce((n, j) => n + elapsedHours(j.created_at, j.closed_at!, j.hours_mode), 0) / done.length
    : null;

  const rows =
    tab === "pendientes"
      ? pending
      : tab === "cerrados"
        ? all.filter((j) => j.status !== "pendiente")
        : all;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi n={`${done.length} de ${recent.length}`} label="realizados (30 días)" />
        <Kpi n={String(pending.length)} label="pendientes" tone={pending.length ? "warn" : undefined} />
        <Kpi n={avg === null ? "—" : formatHours(avg)} label="tiempo promedio de atención" />
        <Kpi
          n={String(recent.filter((j) => j.status === "parcial" || j.status === "no_realizado").length)}
          label="parciales o no realizados"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/admin/trabajos?estado=${t.key}`}
            className={`rounded-full border px-3 py-1 text-sm ${
              tab === t.key ? "border-brand bg-brand text-white" : "border-line bg-surface text-muted hover:bg-bg"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {!rows.length ? (
        <div className="card p-10 text-center text-muted">
          {tab === "pendientes" ? "No hay trabajos pendientes." : "No hay trabajos aquí."}
        </div>
      ) : (
        <ul className="card divide-y divide-line">
          {rows.map((j) => {
            const open = j.status === "pendiente";
            const hours = elapsedHours(j.created_at, open ? now : j.closed_at ?? now, j.hours_mode);
            return (
              <li key={j.id}>
                <Link href={`/admin/trabajos/${j.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-4 hover:bg-bg">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {j.board_serial && <span className="font-mono">{j.board_serial} · </span>}
                      {j.qr_title ?? "Tablero"}
                    </span>
                    <span className="block truncate text-sm text-muted">
                      {JOB_LEVEL_LABEL[j.level]}
                      {j.board_location ? ` · ${j.board_location}` : ""} · creado {fecha(j.created_at)}
                    </span>
                  </span>
                  <span className="text-right text-sm">
                    <span className={`block font-medium ${open && hours >= 48 ? "text-danger" : ""}`}>
                      {open ? `${formatHours(hours)} sin atender` : j.status === "cancelado" ? "—" : `atendido en ${formatHours(hours)}`}
                    </span>
                    <span className="block text-xs text-muted">
                      {open ? HOURS_MODE_LABEL[j.hours_mode] : j.done_by ? `por ${j.done_by}` : ""}
                    </span>
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${TONE[j.status]}`}>{JOB_STATUS_LABEL[j.status]}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Kpi({ n, label, tone }: { n: string; label: string; tone?: "warn" }) {
  return (
    <div className="card p-4 text-center">
      <p className={`text-xl font-semibold ${tone === "warn" ? "text-warn-fg" : ""}`}>{n}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  );
}
