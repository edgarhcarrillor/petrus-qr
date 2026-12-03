import Link from "next/link";
import { Suspense } from "react";
import { Camera, MapPin, Phone, User } from "lucide-react";
import { requireAccount } from "@/lib/account";
import { BUCKET } from "@/lib/constants";
import { fecha } from "@/lib/format";
import { REPORT_CATEGORY_LABEL, REPORT_STATUS_LABEL, type FieldReport } from "@/lib/reports";
import { ReportActions, type ReportEvent } from "./report-actions";

export const metadata = { title: "Avisos de terreno" };

const TABS = [
  { key: "abiertos", label: "Abiertos" },
  { key: "solucionados", label: "Solucionados" },
  { key: "todos", label: "Todos" },
] as const;
type Tab = (typeof TABS)[number]["key"];

export default function AvisosPage(props: PageProps<"/admin/avisos">) {
  return (
    <>
      <h1 className="text-2xl font-semibold">Avisos de terreno</h1>
      <p className="mb-6 text-sm text-muted">
        Lo que reportan los técnicos desde el plano, con su marquilla, hoja y foto. Cambia el estado para llevar el
        seguimiento.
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

  const { supabase, account } = await requireAccount();

  let query = supabase
    .from("field_reports")
    .select("*, qr:qr_codes(title, slug, client_label)")
    .order("created_at", { ascending: false })
    .limit(200);
  if (tab === "abiertos") query = query.neq("status", "solucionado");
  if (tab === "solucionados") query = query.eq("status", "solucionado");
  if (qrId) query = query.eq("qr_id", qrId);

  const { data, error } = await query;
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

  const href = (t: Tab) => `/admin/avisos?estado=${t}${qrId ? `&qr=${qrId}` : ""}`;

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
        {qrId && (
          <Link href={`/admin/avisos?estado=${tab}`} className="text-sm text-brand underline">
            Ver todos los planos
          </Link>
        )}
      </div>

      {!rows.length ? (
        <div className="card p-10 text-center text-muted">
          {tab === "abiertos" ? "No hay avisos abiertos." : "No hay avisos aquí."}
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
                  {r.board_serial && (
                    <span className="rounded-md border border-line px-1.5 py-0.5 font-mono text-xs" title="N° de serie del tablero">
                      S/N {r.board_serial}
                    </span>
                  )}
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
