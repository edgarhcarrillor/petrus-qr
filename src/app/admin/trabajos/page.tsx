import Link from "next/link";
import { Suspense } from "react";
import { Download, Plus, X } from "lucide-react";
import { requireAccount } from "@/lib/account";
import { fecha } from "@/lib/format";
import {
  elapsedHours,
  formatHours,
  HOURS_MODE_LABEL,
  isJobLevel,
  JOB_LEVEL_LABEL,
  JOB_LEVELS,
  JOB_STATUS_LABEL,
  type JobStatus,
  type WorkOrder,
} from "@/lib/jobs";
import { jobFilters, type JobFilters } from "./filters";
import { ScopeSelect } from "@/components/scope-select";
import { areaScope, loadStructure, NO_MATCH, qrIdsInScope } from "@/lib/structure";

export const metadata = { title: "Trabajos" };

const ESTADOS: { key: JobFilters["estado"]; label: string }[] = [
  { key: "pendientes", label: "Abiertos (pendientes)" },
  { key: "cerrados", label: "Cerrados" },
  { key: "realizado", label: "Realizados" },
  { key: "parcial", label: "Realizados parcial" },
  { key: "no_realizado", label: "No realizados" },
  { key: "cancelado", label: "Cancelados" },
  { key: "todos", label: "Todos" },
];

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
        <Link href="/admin/trabajos/nuevo" className="btn btn-primary">
          <Plus size={16} /> Nuevo trabajo
        </Link>
      </div>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <List searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function List({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const f = jobFilters(await searchParams);
  const { supabase, account } = await requireAccount();
  const structure = await loadStructure(supabase);
  const scope = areaScope(structure, f.ubic);
  const scopeQrs = await qrIdsInScope(supabase, scope?.areaIds);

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

  // Todos los trabajos del tipo / tablero / nivel elegido (el estado se filtra después para los indicadores).
  let query = supabase.from("work_orders").select("*").order("created_at", { ascending: false }).limit(3000);
  if (f.qr) query = query.eq("qr_id", f.qr);
  if (scopeQrs) query = query.in("qr_id", scopeQrs.length ? scopeQrs : NO_MATCH);
  if (f.tablero) query = query.eq("board_id", f.tablero);
  if (f.nivel) query = query.eq("level", f.nivel);
  const [jobsRes, qrRes, boardRes] = await Promise.all([
    query,
    supabase.from("qr_codes").select("id, title").order("title"),
    f.tablero ? supabase.from("boards").select("id, serial, name, qr_id").eq("id", f.tablero).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (jobsRes.error) return <p className="text-danger">Error al cargar: {jobsRes.error.message}</p>;
  const scoped = ((jobsRes.data ?? []) as WorkOrder[]).filter((j) => {
    if (!f.q) return true;
    const q = f.q.toLowerCase();
    return [j.board_serial, j.board_location, j.qr_title, j.done_by].some((v) => v?.toLowerCase().includes(q));
  });
  const qrs = (qrRes.data ?? []).filter((q) => !scopeQrs || scopeQrs.includes(q.id));
  const board = boardRes.data;
  const now = new Date();

  // Indicadores de los últimos 30 días (sin cancelados) sobre lo filtrado.
  const since = now.getTime() - 30 * 86_400_000;
  const recent = scoped.filter((j) => j.status !== "cancelado" && new Date(j.created_at).getTime() >= since);
  const done = recent.filter((j) => j.status === "realizado");
  const pending = scoped.filter((j) => j.status === "pendiente");
  const avg = done.length ? done.reduce((n, j) => n + elapsedHours(j.created_at, j.closed_at!, j.hours_mode), 0) / done.length : null;

  const rows = scoped.filter((j) =>
    f.estado === "todos"
      ? true
      : f.estado === "pendientes"
        ? j.status === "pendiente"
        : f.estado === "cerrados"
          ? j.status !== "pendiente"
          : j.status === f.estado,
  );

  // Resumen por tipo de tablero (solo sin filtro de tipo).
  const byType = new Map<string, { title: string; total: number; open: number; done: number; bad: number }>();
  if (!f.qr && !f.tablero) {
    for (const j of scoped) {
      if (j.status === "cancelado") continue;
      const key = j.qr_id ?? `x:${j.qr_title}`;
      const t = byType.get(key) ?? { title: j.qr_title ?? "QR eliminado", total: 0, open: 0, done: 0, bad: 0 };
      t.total++;
      if (j.status === "pendiente") t.open++;
      else if (j.status === "realizado") t.done++;
      else t.bad++;
      byType.set(key, t);
    }
  }

  const exportParams = new URLSearchParams();
  if (f.ubic) exportParams.set("ubic", f.ubic);
  if (f.qr) exportParams.set("qr", f.qr);
  if (f.tablero) exportParams.set("tablero", f.tablero);
  if (f.nivel) exportParams.set("nivel", f.nivel);
  const exportHref = `/admin/trabajos/exportar${exportParams.size ? `?${exportParams}` : ""}`;

  return (
    <div className="flex flex-col gap-5">
      <form className="card flex flex-wrap items-end gap-3 p-4" action="/admin/trabajos">
        {structure.length > 0 && (
          <label className="field min-w-52 flex-1">
            <span>Ubicación</span>
            <ScopeSelect structure={structure} value={scope?.value} />
          </label>
        )}
        <label className="field min-w-44 flex-1">
          <span>Tipo de tablero (QR)</span>
          <select name="qr" defaultValue={f.qr ?? ""}>
            <option value="">Todos los tipos</option>
            {qrs.map((q) => (
              <option key={q.id} value={q.id}>
                {q.title}
              </option>
            ))}
          </select>
        </label>
        <label className="field min-w-40">
          <span>Estado</span>
          <select name="estado" defaultValue={f.estado}>
            {ESTADOS.map((e) => (
              <option key={e.key} value={e.key}>
                {e.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field min-w-36">
          <span>Nivel</span>
          <select name="nivel" defaultValue={f.nivel ?? ""}>
            <option value="">Todos</option>
            {JOB_LEVELS.map((l) => (
              <option key={l.key} value={l.key}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field min-w-40 flex-1">
          <span>Serial, ubicación o técnico</span>
          <input name="q" defaultValue={f.q ?? ""} placeholder="Ej: TC-014" />
        </label>
        {f.tablero && <input type="hidden" name="tablero" value={f.tablero} />}
        <button className="btn btn-primary">Filtrar</button>
        {(f.ubic || f.qr || f.tablero || f.nivel || f.q || f.estado !== "pendientes") && (
          <Link href="/admin/trabajos" className="btn">
            Limpiar
          </Link>
        )}
      </form>

      {f.tablero && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          Historial del tablero{" "}
          <span className="rounded-full bg-brand/10 px-3 py-1 font-medium text-brand">
            <span className="font-mono">{board?.serial ?? "quitado"}</span>
            {board?.name ? ` · ${board.name}` : ""}
          </span>
          <Link
            href={`/admin/trabajos?estado=${f.estado}${f.qr ? `&qr=${f.qr}` : ""}`}
            className="inline-flex items-center gap-1 text-muted underline"
          >
            <X size={14} /> quitar
          </Link>
          {board && (
            <Link href={`/admin/qr/${board.qr_id}/tableros`} className="text-brand underline">
              ver tableros de este tipo
            </Link>
          )}
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi n={`${done.length} de ${recent.length}`} label="realizados (30 días)" />
        <Kpi n={String(pending.length)} label="pendientes" tone={pending.length ? "warn" : undefined} />
        <Kpi n={avg === null ? "—" : formatHours(avg)} label="tiempo promedio de atención" />
        <Kpi n={String(recent.filter((j) => j.status === "parcial" || j.status === "no_realizado").length)} label="parciales o no realizados" />
      </div>

      {byType.size > 1 && (
        <div className="card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-xs text-muted">
              <tr>
                <th className="p-3">Tipo de tablero</th>
                <th className="p-3 text-right">Pendientes</th>
                <th className="p-3 text-right">Realizados</th>
                <th className="p-3 text-right">Parciales / no realizados</th>
                <th className="p-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {[...byType.entries()].map(([key, t]) => (
                <tr key={key}>
                  <td className="p-3">
                    {key.startsWith("x:") ? (
                      t.title
                    ) : (
                      <Link href={`/admin/trabajos?qr=${key}&estado=todos${f.ubic ? `&ubic=${f.ubic}` : ""}`} className="font-medium text-brand hover:underline">
                        {t.title}
                      </Link>
                    )}
                  </td>
                  <td className={`p-3 text-right ${t.open ? "font-medium text-warn-fg" : ""}`}>{t.open}</td>
                  <td className="p-3 text-right">{t.done}</td>
                  <td className={`p-3 text-right ${t.bad ? "text-danger" : ""}`}>{t.bad}</td>
                  <td className="p-3 text-right text-muted">{t.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">
          {rows.length} trabajo{rows.length === 1 ? "" : "s"}
          {rows.length >= 3000 ? " (se muestran los 3000 más recientes)" : ""}
        </p>
        { }
        <a href={exportHref} className="btn" download>
          <Download size={16} /> Exportar no realizados{f.ubic || f.qr || f.tablero || f.nivel ? " (filtrados)" : ""}
        </a>
      </div>

      {!rows.length ? (
        <div className="card p-10 text-center text-muted">No hay trabajos con estos filtros.</div>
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
                      {isJobLevel(j.level) ? JOB_LEVEL_LABEL[j.level] : j.level}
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
