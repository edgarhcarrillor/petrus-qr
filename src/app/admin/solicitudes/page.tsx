import Link from "next/link";
import { Suspense } from "react";
import { requireSuperadmin } from "@/lib/account";
import { fecha } from "@/lib/format";
import { clp } from "@/lib/pricing";
import { REQUEST_STATUS_LABEL, type QuoteRequest } from "@/lib/requests";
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
      </Suspense>
    </>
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
