import Link from "next/link";
import { Suspense } from "react";
import { Camera, MapPin, Phone, User } from "lucide-react";
import { requireAccount } from "@/lib/account";
import { BUCKET } from "@/lib/constants";
import { daysAgoIso, fecha } from "@/lib/format";
import { OPEN_REPORT_STATUSES, REPORT_CATEGORY_LABEL, REPORT_STATUS_LABEL, type FieldReport } from "@/lib/reports";
import { ReportActions, type ReportEvent } from "./report-actions";
import { ScopeSelect } from "@/components/scope-select";
import { areaScope, loadStructure, NO_MATCH, qrIdsInScope } from "@/lib/structure";

export const metadata = { title: "Avisos de terreno" };

const TABS = [
  { key: "abiertos", label: "Abiertos" },
  { key: "solucionados", label: "Solucionados" },
  { key: "todos", label: "Todos" },
  { key: "spam", label: "Spam" },
] as const;
type Tab = (typeof TABS)[number]["key"];

/** Avisos de un QR en 24 h a partir de los cuales se alerta. */
const SPIKE_PER_DAY = 5;

export default function AvisosPage(props: PageProps<"/admin/avisos">) {
  return (
    <>
      <h1 className="text-2xl font-semibold">Avisos de terreno</h1>
      <p className="mb-6 text-sm text-muted">
        Lo que reportan los técnicos desde el plano, con su marquilla, hoja y foto. Fíltralos por operación, mina,
        planta o QR, y cambia el estado para llevar el seguimiento.
      </p>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <List searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

type Row = FieldReport & { qr: { title: string; slug: string; client_label: string | null } | null };

async function List({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const tab: Tab = TABS.some((t) => t.key === sp.estado) ? (sp.estado as Tab) : "abiertos";
  const qrId = typeof sp.qr === "string" && /^[0-9a-f-]{36}$/i.test(sp.qr) ? sp.qr : null;
  const boardId = typeof sp.tablero === "string" && /^[0-9a-f-]{36}$/i.test(sp.tablero) ? sp.tablero : null;

  const { supabase, account } = await requireAccount();
  const structure = await loadStructure(supabase);
  const scope = areaScope(structure, sp.ubic);
  const scopeQrs = await qrIdsInScope(supabase, scope?.areaIds);

  let query = supabase
    .from("field_reports")
    .select("*, qr:qr_codes(title, slug, client_label)")
    .order("created_at", { ascending: false })
    .limit(200);
  if (tab === "abiertos") query = query.in("status", OPEN_REPORT_STATUSES);
  if (tab === "solucionados") query = query.eq("status", "solucionado");
  if (tab === "todos") query = query.neq("status", "spam");
  if (tab === "spam") query = query.eq("status", "spam");
  if (qrId) query = query.eq("qr_id", qrId);
  if (boardId) query = query.eq("board_id", boardId);
  if (scopeQrs) query = query.in("qr_id", scopeQrs.length ? scopeQrs : NO_MATCH);

  // QR para el selector, el tablero filtrado y el resumen por QR (todos los avisos, sin el filtro de estado).
  const dayAgo = daysAgoIso(1);
  const [res, qrRes, boardRes, sumRes, recentRes] = await Promise.all([
    query,
    supabase.from("qr_codes").select("id, title, client_label").order("title"),
    boardId ? supabase.from("boards").select("id, serial, name, qr_id").eq("id", boardId).maybeSingle() : Promise.resolve({ data: null }),
    qrId || boardId
      ? Promise.resolve({ data: [] })
      : (scopeQrs ? supabase.from("field_reports").select("qr_id, qr_title, status").in("qr_id", scopeQrs.length ? scopeQrs : NO_MATCH) : supabase.from("field_reports").select("qr_id, qr_title, status")).limit(10000),
    // Muchos avisos de un mismo QR en 24 h: posible código filtrado o abuso.
    supabase.from("field_reports").select("qr_id").gte("created_at", dayAgo).neq("status", "spam").limit(2000),
  ]);
  const { data, error } = res;
  if (error) return <p className="text-danger">Error al cargar: {error.message}</p>;
  const rows = (data ?? []) as Row[];

  // Historial de cada aviso (quién cambió el estado, cuándo y qué se hizo).
  const events = new Map<string, ReportEvent[]>();
  if (rows.length) {
    const { data: ev } = await supabase
      .from("field_report_events")
      .select("id, report_id, status, note, done_by, actor_email, created_at")
      .in("report_id", rows.map((r) => r.id))
      .order("created_at");
    for (const e of ev ?? []) {
      events.set(e.report_id, [...(events.get(e.report_id) ?? []), { ...e, when: fecha(e.created_at) } as ReportEvent]);
    }
  }

  // Fotos: URLs firmadas con la sesión del dueño (la foto está en su carpeta).
  const paths = rows.flatMap((r) => (r.photo_path ? [r.photo_path] : []));
  const photos = new Map<string, string>();
  if (paths.length) {
    const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 60 * 30);
    signed?.forEach((s, i) => s.signedUrl && photos.set(paths[i], s.signedUrl));
  }

  const qrs = qrRes.data ?? [];
  const board = boardRes.data;
  const extra = `${scope ? `&ubic=${scope.value}` : ""}${qrId ? `&qr=${qrId}` : ""}${boardId ? `&tablero=${boardId}` : ""}`;
  const href = (t: Tab) => `/admin/avisos?estado=${t}${extra}`;

  // Resumen: avisos abiertos y solucionados de cada QR.
  const byQr = new Map<string, { title: string; open: number; done: number }>();
  for (const r of (sumRes.data ?? []) as { qr_id: string | null; qr_title: string | null; status: string }[]) {
    const key = r.qr_id ?? `x:${r.qr_title}`;
    const t = byQr.get(key) ?? { title: qrs.find((q) => q.id === r.qr_id)?.title ?? r.qr_title ?? "QR eliminado", open: 0, done: 0 };
    if (r.status === "spam") continue;
    if (r.status === "solucionado") t.done++;
    else t.open++;
    byQr.set(key, t);
  }
  const recent = new Map<string, number>();
  for (const r of (recentRes.data ?? []) as { qr_id: string | null }[]) {
    if (r.qr_id) recent.set(r.qr_id, (recent.get(r.qr_id) ?? 0) + 1);
  }
  const spikes = [...recent.entries()]
    .filter(([, n]) => n >= SPIKE_PER_DAY)
    .map(([id, n]) => ({ id, n, title: qrs.find((q) => q.id === id)?.title ?? "QR" }));
  const summary = [...byQr.entries()].sort((a, b) => b[1].open - a[1].open || a[1].title.localeCompare(b[1].title, "es"));

  return (
    <div className="flex flex-col gap-4">
      {!account.feat_feedback && (
        <p className="rounded-xl bg-warn-bg px-4 py-3 text-sm text-warn-fg">
          Tu paquete no incluye <strong>retroalimentación de terreno</strong>: los técnicos no ven el botón «Reportar»
          en tus planos.{" "}
          <Link href="/admin/cuenta" className="font-medium underline">
            Agrégala desde Mi cuenta
          </Link>
          .
        </p>
      )}

      {spikes.map((s) => (
        <div key={s.id} className="rounded-xl border border-danger/40 bg-red-50 px-4 py-3 text-sm text-danger">
          <strong>{s.title}</strong> recibió {s.n} avisos en las últimas 24 horas. Si no son reales, márcalos como spam
          y, desde la{" "}
          <Link href={`/admin/qr/${s.id}#seguridad`} className="font-medium underline">
            ficha del QR
          </Link>
          , pide el N° de serie para reportar, pausa los avisos o reemplaza el QR.
        </div>
      ))}

      <form className="card flex flex-wrap items-end gap-3 p-4" action="/admin/avisos">
        {structure.length > 0 && (
          <label className="field min-w-52 flex-1">
            <span>Ubicación</span>
            <ScopeSelect structure={structure} value={scope?.value} />
          </label>
        )}
        <label className="field min-w-52 flex-1">
          <span>QR</span>
          <select name="qr" defaultValue={qrId ?? ""}>
            <option value="">Todos los QR</option>
            {qrs.filter((q) => !scopeQrs || scopeQrs.includes(q.id)).map((q) => (
              <option key={q.id} value={q.id}>
                {q.title}
                {q.client_label ? ` — ${q.client_label}` : ""}
              </option>
            ))}
          </select>
        </label>
        <input type="hidden" name="estado" value={tab} />
        <button className="btn btn-primary">Ver</button>
        {qrId && (
          <Link href={`/admin/qr/${qrId}/tableros`} className="btn">
            Tableros de este QR
          </Link>
        )}
      </form>

      {boardId && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          Avisos del tablero{" "}
          <span className="rounded-full bg-brand/10 px-3 py-1 font-medium text-brand">
            <span className="font-mono">{board?.serial ?? "quitado"}</span>
            {board?.name ? ` · ${board.name}` : ""}
          </span>
          <Link href={`/admin/avisos?estado=${tab}${qrId ? `&qr=${qrId}` : ""}`} className="text-muted underline">
            quitar
          </Link>
        </p>
      )}

      {summary.length > 1 && (
        <div className="card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-xs text-muted">
              <tr>
                <th className="p-3">QR</th>
                <th className="p-3 text-right">Abiertos</th>
                <th className="p-3 text-right">Solucionados</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {summary.map(([key, t]) => (
                <tr key={key}>
                  <td className="p-3">
                    {key.startsWith("x:") ? (
                      t.title
                    ) : (
                      <Link href={`/admin/avisos?estado=${tab}&qr=${key}${scope ? `&ubic=${scope.value}` : ""}`} className="font-medium text-brand hover:underline">
                        {t.title}
                      </Link>
                    )}
                  </td>
                  <td className={`p-3 text-right ${t.open ? "font-medium text-danger" : ""}`}>{t.open}</td>
                  <td className="p-3 text-right text-muted">{t.done}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={href(t.key)}
            className={`rounded-full border px-3 py-1 text-sm ${
              tab === t.key ? "border-brand bg-brand text-white" : "border-line bg-surface text-muted hover:bg-bg"
            }`}
          >
            {t.label}
          </Link>
        ))}
        {(qrId || boardId || scope) && (
          <Link href={`/admin/avisos?estado=${tab}`} className="text-sm text-brand underline">
            Ver todos los QR
          </Link>
        )}
      </div>

      {!rows.length ? (
        <div className="card p-10 text-center text-muted">
          {tab === "abiertos" ? "No hay avisos abiertos." : tab === "spam" ? "No hay avisos marcados como spam." : "No hay avisos aquí."}
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((r) => (
            <li key={r.id} className="card flex flex-col gap-3 p-4 sm:flex-row">
              {r.photo_path && photos.get(r.photo_path) ? (
                <a href={photos.get(r.photo_path)} target="_blank" rel="noreferrer" className="shrink-0" title="Ver foto">
                  {/* eslint-disable-next-line @next/next/no-img-element -- URL firmada de Storage */}
                  <img
                    src={photos.get(r.photo_path)}
                    alt="Foto del aviso"
                    className="h-28 w-full rounded-lg object-cover sm:w-28"
                  />
                </a>
              ) : r.photo_path ? (
                <span className="grid h-28 w-28 shrink-0 place-items-center rounded-lg bg-bg text-muted">
                  <Camera size={20} />
                </span>
              ) : null}

              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {r.status === "nuevo" && <span className="size-2 rounded-full bg-danger" title="Nuevo" />}
                  <span className="rounded-full bg-bg px-2 py-0.5 text-xs font-medium">{REPORT_CATEGORY_LABEL[r.category]}</span>
                  {r.board_serial &&
                    (r.board_id ? (
                      <Link
                        href={`/admin/avisos?estado=${tab}&qr=${r.qr_id}&tablero=${r.board_id}`}
                        className="rounded-md border border-line px-1.5 py-0.5 font-mono text-xs hover:border-brand hover:text-brand"
                        title="Ver los avisos de este tablero"
                      >
                        S/N {r.board_serial}
                      </Link>
                    ) : (
                      <span className="rounded-md border border-line px-1.5 py-0.5 font-mono text-xs" title="N° de serie del tablero">
                        S/N {r.board_serial}
                      </span>
                    ))}
                  {r.marquilla && <span className="font-mono text-sm font-bold">{r.marquilla}</span>}
                  <span className="text-sm text-muted">· {fecha(r.created_at)}</span>
                  {tab === "todos" && <span className="text-xs text-muted">· {REPORT_STATUS_LABEL[r.status]}</span>}
                </div>

                <p className="text-sm">
                  {r.qr ? (
                    <Link href={`/admin/avisos?estado=${tab}&qr=${r.qr_id}`} className="font-medium hover:underline">
                      {r.qr.title}
                    </Link>
                  ) : (
                    <span>
                      <span className="font-medium">{r.qr_title ?? "Plano"}</span>{" "}
                      <span className="rounded bg-bg px-1.5 py-0.5 text-xs text-muted">QR eliminado</span>
                    </span>
                  )}
                  {r.qr?.client_label && <span className="text-muted"> · {r.qr.client_label}</span>}
                  {r.page_label && (
                    <span className="text-muted">
                      {" "}
                      <MapPin size={12} className="inline" /> {r.page_label}
                    </span>
                  )}
                </p>

                <p className="whitespace-pre-wrap">{r.message}</p>

                {(r.reporter_name || r.reporter_phone) && (
                  <p className="flex flex-wrap gap-x-4 text-sm text-muted">
                    {r.reporter_name && (
                      <span>
                        <User size={13} className="inline" /> {r.reporter_name}
                      </span>
                    )}
                    {r.reporter_phone && (
                      <a href={`tel:${r.reporter_phone.replace(/[^\d+]/g, "")}`} className="text-brand underline">
                        <Phone size={13} className="inline" /> {r.reporter_phone}
                      </a>
                    )}
                  </p>
                )}

                {r.owner_note && !events.get(r.id)?.length && <p className="text-sm text-muted">Nota: {r.owner_note}</p>}
                <ReportActions
                  id={r.id}
                  status={r.status}
                  readOnly={!account.editable}
                  events={events.get(r.id) ?? []}
                  myName={account.contact_name}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
