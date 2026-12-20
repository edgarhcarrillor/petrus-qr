import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireAccount } from "@/lib/account";
import { BUCKET } from "@/lib/constants";
import { fecha } from "@/lib/format";
import {
  elapsedHours,
  formatHours,
  HOURS_MODE_LABEL,
  JOB_LEVEL_LABEL,
  JOB_STATUS_LABEL,
  TASK_STATE_LABEL,
  type WorkOrder,
} from "@/lib/jobs";
import { CancelJobButton } from "./cancel-button";

export const metadata = { title: "Trabajo" };

export default function TrabajoPage(props: PageProps<"/admin/trabajos/[id]">) {
  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/admin/trabajos" className="text-sm text-muted hover:underline">
        ← Trabajos
      </Link>
      <Suspense fallback={<p className="mt-4 text-muted">Cargando…</p>}>
        <Detail params={props.params} />
      </Suspense>
    </div>
  );
}

async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, account } = await requireAccount();
  const { data } = await supabase.from("work_orders").select("*").eq("id", id).maybeSingle();
  const j = data as WorkOrder | null;
  if (!j) notFound();

  const open = j.status === "pendiente";
  const hours = elapsedHours(j.created_at, open ? new Date() : j.closed_at ?? new Date(), j.hours_mode);
  const paths = [...j.before_photos, ...j.after_photos];
  const signed = new Map<string, string>();
  if (paths.length) {
    const { data: urls } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 60 * 30);
    urls?.forEach((u, i) => u.signedUrl && signed.set(paths[i], u.signedUrl));
  }
  const results = new Map((j.results ?? []).map((r) => [r.task, r.state]));

  return (
    <div className="mt-2 flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">
          {j.board_serial && <span className="font-mono">{j.board_serial} · </span>}
          {j.qr_title ?? "Tablero"}
        </h1>
        <p className="text-sm text-muted">
          {JOB_LEVEL_LABEL[j.level]}
          {j.board_location ? ` · ${j.board_location}` : ""}
          {j.board_id && (
            <>
              {" · "}
              <Link href={`/admin/trabajos?tablero=${j.board_id}&estado=todos`} className="text-brand underline">
                historial del tablero
              </Link>
            </>
          )}
          {j.qr_id ? (
            <>
              {" · "}
              <Link href={`/admin/qr/${j.qr_id}`} className="text-brand underline">
                ver QR
              </Link>
            </>
          ) : (
            " · QR eliminado"
          )}
        </p>
      </div>

      <section className="card grid gap-x-6 gap-y-2 p-5 text-sm sm:grid-cols-2">
        <Row k="Estado" v={JOB_STATUS_LABEL[j.status]} />
        <Row k="Horario" v={HOURS_MODE_LABEL[j.hours_mode]} />
        <Row k="Creado" v={`${fecha(j.created_at)}${j.created_by ? ` · ${j.created_by}` : ""}`} />
        <Row k={open ? "Sin atender" : "Tiempo de atención"} v={j.status === "cancelado" ? "—" : formatHours(hours)} />
        {j.closed_at && <Row k={j.status === "cancelado" ? "Cancelado" : "Cerrado"} v={fecha(j.closed_at)} />}
        {j.done_by && <Row k="Atendido por" v={`${j.done_by}${j.done_phone ? ` · ${j.done_phone}` : ""}`} />}
      </section>

      {j.instructions && (
        <section className="card p-5">
          <h2 className="mb-2 font-semibold">Instrucciones</h2>
          <p className="whitespace-pre-wrap text-sm">{j.instructions}</p>
        </section>
      )}

      <section className="card p-5">
        <h2 className="mb-3 font-semibold">Tareas</h2>
        <ul className="flex flex-col gap-1.5 text-sm">
          {j.checklist.map((t) => {
            const st = results.get(t);
            return (
              <li key={t} className="flex items-start justify-between gap-3">
                <span>{t}</span>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                    st === "hecho" ? "bg-green-50 text-ok" : st === "no_aplica" ? "bg-bg text-muted" : st ? "bg-red-50 text-danger" : "text-muted"
                  }`}
                >
                  {st ? TASK_STATE_LABEL[st] : open ? "—" : "Sin respuesta"}
                </span>
              </li>
            );
          })}
        </ul>
        {j.tech_comment && (
          <p className="mt-4 whitespace-pre-wrap rounded-lg bg-bg p-3 text-sm">
            <strong>Comentario del técnico:</strong> {j.tech_comment}
          </p>
        )}
      </section>

      {paths.length > 0 && (
        <section className="grid gap-6 sm:grid-cols-2">
          <Photos title="Antes" paths={j.before_photos} signed={signed} />
          <Photos title="Después" paths={j.after_photos} signed={signed} />
        </section>
      )}

      {open && account.editable && <CancelJobButton id={j.id} />}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <p>
      <span className="text-muted">{k}: </span>
      <span className="font-medium">{v}</span>
    </p>
  );
}

function Photos({ title, paths, signed }: { title: string; paths: string[]; signed: Map<string, string> }) {
  return (
    <div className="card p-4">
      <h2 className="mb-3 font-semibold">{title}</h2>
      {!paths.length ? (
        <p className="text-sm text-muted">Sin fotos.</p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {paths.map((p) =>
            signed.get(p) ? (
              <a key={p} href={signed.get(p)} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element -- URL firmada de Storage */}
                <img src={signed.get(p)} alt={`Foto ${title.toLowerCase()}`} className="aspect-square w-full rounded-lg object-cover" />
              </a>
            ) : null,
          )}
        </div>
      )}
    </div>
  );
}
