import type { Metadata } from "next";
import { Suspense } from "react";
import { Brand } from "@/components/brand";
import { issueHoldToken } from "@/lib/hold";
import { getPublicQr, isRetiredSlug, pendingJobs, publicBoards, signPages } from "@/lib/public-qr";
import { isJobLevel } from "@/lib/jobs";
import { fechaCorta } from "@/lib/billing";
import { JobBanner } from "./job-banner";
import { HoldGate } from "./hold-gate";
import { ReportButton } from "./report-button";
import { Viewer } from "./viewer";

export const metadata: Metadata = {
  title: "Contenido",
  robots: { index: false, follow: false, nocache: true },
};

/** Visor público: /v/<slug>. Se llega aquí desde /q/<slug> o por link compartido. */
export default function ViewPage(props: PageProps<"/v/[slug]">) {
  return (
    <div className="flex h-dvh flex-col bg-neutral-900 text-white">
      <Suspense fallback={<Message title="Cargando…" />}>
        <Content params={props.params} />
      </Suspense>
    </div>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const found = await getPublicQr(slug);

  if (!found) {
    return (await isRetiredSlug(slug)) ? (
      <Message
        title="Este QR fue reemplazado"
        text="Este código ya no está vigente. Escanea el QR nuevo pegado en el tablero o pídelo al encargado."
      />
    ) : (
      <Message title="QR no encontrado" text="Este código no existe o fue eliminado." />
    );
  }
  const { qr, version } = found;
  if (!qr.is_active) return <Message title="No disponible" text="Este contenido está pausado por ahora." />;
  if (!version) return <Message title={qr.title} text="Todavía no hay contenido publicado en este QR." />;

  // Tableros de este tipo (para que el técnico elija el serial al reportar) y sus trabajos pendientes.
  const canReport = found.featFeedback && found.phase !== "espera" && version.kind !== "link";
  const [boards, pending] = await Promise.all([
    // Con N° de serie obligatorio, la lista no se envía: hay que leerlo en la placa.
    canReport && !found.serialRequired ? publicBoards(found) : Promise.resolve([]),
    pendingJobs(found),
  ]);

  const header = (
    <header className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5">
      <div className="min-w-0">
        <h1 className="truncate text-sm font-semibold">{qr.title}</h1>
        {version.body && version.kind !== "text" && (
          <p className="truncate text-xs text-white/60">{version.body}</p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {canReport && <ReportButton slug={qr.slug} boards={boards} requireSerial={found.serialRequired} />}
        {/* «Compartir Petrus QR»: el logo lleva a la página promocional con el QR de origen. */}
        <a href={`/?ref=${qr.slug}`} title="¿Qué es Petrus QR?" target="_blank" rel="noopener">
          <Brand dark height={26} label={false} priority />
        </a>
      </div>
    </header>
  );

  // Trabajos de mantenimiento pendientes en los tableros de este tipo (franja verde).
  const jobs = pending.filter((j) => isJobLevel(j.level));
  const banner = jobs.length ? (
    <JobBanner
      slug={qr.slug}
      jobs={jobs.map((j) => ({
        id: j.id,
        serial: j.board_serial,
        location: j.board_location,
        level: j.level as "menor" | "medio" | "mayor",
        instructions: j.instructions,
        checklist: j.checklist,
        created: fechaCorta(j.created_at.slice(0, 10)),
      }))}
    />
  ) : null;

  // Cuenta del dueño con pago pendiente hace más de 30 días: espera de 2:30.
  if (found.phase === "espera") {
    return <HoldGate slug={qr.slug} title={qr.title} token={issueHoldToken(qr.slug)} header={header} />;
  }

  if (version.kind === "link" && version.link_url) {
    return (
      <Message title={qr.title}>
        <a href={version.link_url} className="btn btn-primary mt-4" rel="noreferrer">
          Abrir enlace
        </a>
      </Message>
    );
  }

  if (version.kind === "text") {
    return (
      <>
        {header}
        {banner}
        <main className="flex-1 overflow-y-auto bg-bg text-fg">
          <article className="mx-auto max-w-2xl whitespace-pre-wrap p-6 text-base leading-relaxed">
            {version.body}
          </article>
        </main>
      </>
    );
  }

  const pages = await signPages(version);
  if (!pages.length) return <Message title={qr.title} text="No se pudo cargar el contenido. Intenta de nuevo." />;

  return (
    <>
      {header}
      {banner}
      <Viewer pages={pages} title={qr.title} slug={qr.slug} searchable={version.kind === "pdf" && version.searchable && found.featSearch} />
    </>
  );
}

function Message({ title, text, children }: { title: string; text?: string; children?: React.ReactNode }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
      <Brand dark variant="powered" height={64} label={false} priority className="mb-6" />
      <h1 className="text-xl font-semibold">{title}</h1>
      {text && <p className="max-w-sm text-white/70">{text}</p>}
      {children}
    </main>
  );
}
