import Link from "next/link";
import { Suspense } from "react";
import { requireSuperadmin } from "@/lib/account";
import { fecha } from "@/lib/format";
import { clp } from "@/lib/pricing";
import { REQUEST_STATUS_LABEL, type Lead, type QuoteRequest } from "@/lib/requests";
import { LeadActions } from "./lead-actions";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Solicitudes" };

export default function SolicitudesPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Solicitudes</h1>
      <p className="mb-6 text-sm text-muted">
        Cotizaciones desde la página pública y funciones o planos que piden los clientes.
      </p>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <List />
        <Leads />
      </Suspense>
    </>
  );
}

/** Contactos que dejaron sus datos en la página promocional (/). */
async function Leads() {
  await requireSuperadmin();
  const { data, error } = await createAdminClient()
    .from("leads")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) return <p className="mt-8 text-danger">Error al cargar contactos: {error.message}</p>;
  const rows = (data ?? []) as Lead[];
  const open = rows.filter((r) => r.status === "nuevo");
  const closed = rows.filter((r) => r.status !== "nuevo").slice(0, 20);

  const item = (r: Lead) => (
    <li key={r.id} className="flex flex-col gap-2 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="font-medium">
          {r.name}
          {r.company && <span className="text-muted"> · {r.company}</span>}
          {r.role && <span className="text-muted"> · {r.role}</span>}
        </span>
        <span className="text-sm text-muted">
          {r.status === "nuevo" ? fecha(r.created_at) : r.status === "contactado" ? "Contactado" : "Descartado"}
        </span>
      </div>
      <p className="flex flex-wrap gap-x-4 text-sm">
        <a href={`mailto:${r.email}`} className="text-brand underline">
          {r.email}
        </a>
        {r.phone && (
          <a href={`tel:${r.phone.replace(/[^\d+]/g, "")}`} className="text-brand underline">
            {r.phone}
          </a>
        )}
        {r.referrer && <span className="text-muted">Llegó desde el QR /q/{r.referrer}</span>}
      </p>
      {r.message && <p className="whitespace-pre-wrap text-sm">{r.message}</p>}
      <LeadActions id={r.id} status={r.status} />
    </li>
  );

  return (
    <div className="mt-8 flex flex-col gap-8">
      <section>
        <h2 className="mb-2 font-semibold">
          Contactos desde la página promocional {open.length > 0 && <span className="text-muted">({open.length})</span>}
        </h2>
        {!open.length ? (
          <p className="text-sm text-muted">No hay contactos nuevos.</p>
        ) : (
          <ul className="card divide-y divide-line">{open.map(item)}</ul>
        )}
      </section>
      {closed.length > 0 && (
        <section>
          <h2 className="mb-2 font-semibold">Contactos atendidos</h2>
          <ul className="card divide-y divide-line">{closed.map(item)}</ul>
        </section>
      )}
    </div>
  );
}

async function List() {
  await requireSuperadmin();
  const { data, error } = await createAdminClient()
    .from("quote_requests")
    .select("*, account:accounts(company)")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) return <p className="text-danger">Error al cargar: {error.message}</p>;

  const rows = (data ?? []) as (QuoteRequest & { account: { company: string } | null })[];
  const open = rows.filter((r) => r.status === "pendiente");
  const waiting = rows.filter((r) => r.status === "cuenta_creada");
  const closed = rows.filter((r) => r.status === "activada" || r.status === "descartada").slice(0, 30);

  return (
    <div className="flex flex-col gap-8">
      <Section title="Por atender" rows={open} empty="No hay solicitudes nuevas." />
      <Section title="Cuenta creada, esperando pago" rows={waiting} />
      <Section title="Cerradas recientemente" rows={closed} />
    </div>
  );
}

function Section({
  title,
  rows,
  empty,
}: {
  title: string;
  rows: (QuoteRequest & { account: { company: string } | null })[];
  empty?: string;
}) {
  if (!rows.length && !empty) return null;
  return (
    <section>
      <h2 className="mb-2 font-semibold">
        {title} {rows.length > 0 && <span className="text-muted">({rows.length})</span>}
      </h2>
      {!rows.length ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <ul className="card divide-y divide-line">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/solicitudes/${r.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-4 hover:bg-bg">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    {r.company ?? r.account?.company ?? "—"}{" "}
                    <span className="ml-1 rounded-full bg-bg px-2 py-0.5 text-xs font-normal text-muted">
                      {r.kind === "nueva" ? "Cotización" : "Ampliación"}
                    </span>
                  </span>
                  <span className="block truncate text-sm text-muted">{r.summary}</span>
                </span>
                <span className="text-right text-sm">
                  <span className="block font-semibold">{clp(r.total_clp)} + IVA</span>
                  <span className="block text-muted">
                    {r.status === "pendiente" ? fecha(r.created_at) : REQUEST_STATUS_LABEL[r.status]}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
