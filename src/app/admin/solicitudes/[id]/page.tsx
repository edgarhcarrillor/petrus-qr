import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireSuperadmin } from "@/lib/account";
import { fecha } from "@/lib/format";
import { clp, termOf } from "@/lib/pricing";
import { getRequest, REQUEST_STATUS_LABEL } from "@/lib/requests";
import { createAdminClient } from "@/lib/supabase/admin";
import { RequestActions } from "./request-actions";

export const metadata = { title: "Solicitud" };

export default function SolicitudPage(props: PageProps<"/admin/solicitudes/[id]">) {
  return (
    <>
      <Link href="/admin/solicitudes" className="text-sm text-muted hover:underline">
        ← Solicitudes
      </Link>
      <Suspense fallback={<p className="mt-4 text-muted">Cargando…</p>}>
        <Detail params={props.params} />
      </Suspense>
    </>
  );
}

async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireSuperadmin();
  const r = await getRequest(id);
  if (!r) notFound();

  let company = r.company;
  if (r.owner_id) {
    const { data } = await createAdminClient().from("accounts").select("company").eq("owner_id", r.owner_id).maybeSingle();
    company = data?.company ?? company;
  }
  const term = termOf(r.term_months);

  const rows: [string, React.ReactNode][] =
    r.kind === "nueva"
      ? [
          ["Empresa", r.company],
          ["Contacto", r.contact_name],
          ["Correo", r.email && <a href={`mailto:${r.email}`} className="text-brand underline">{r.email}</a>],
          ["Teléfono", r.phone],
          ["Documento", r.billing_type === "persona" ? "Boleta" : "Factura"],
          ["RUT", r.billing_rut],
          ["Paquete", r.summary],
          ["Precio de lista", `${clp(r.monthly_clp)} al mes`],
          ["Plazo", term ? `${term.label}${term.discountPct ? ` (−${term.discountPct}%)` : ""}` : `${r.term_months} meses`],
          ["Total a pagar", `${clp(r.total_clp)} + IVA`],
          ["Ajuste de planos", r.adjust_service ? "Quiere cotizarlo" : "No"],
          ["Comentarios", r.message],
          ["Llegó desde el QR", r.referrer && `/q/${r.referrer}`],
        ]
      : [
          ["Cliente", r.owner_id && <Link href={`/admin/cuentas/${r.owner_id}`} className="text-brand underline">{company}</Link>],
          ["Pide", r.summary],
          ["Prorrateo", `${r.months_charged ?? "—"} meses restantes · descuento del contrato ${r.discount_pct}%`],
          ["Nuevo precio de lista", `${clp(r.monthly_clp)} al mes`],
          ["Total a pagar", `${clp(r.total_clp)} + IVA`],
        ];

  return (
    <div className="mt-2 flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{company ?? "Solicitud"}</h1>
        <span className="rounded-full bg-bg px-2.5 py-0.5 text-sm text-muted">
          {r.kind === "nueva" ? "Cotización" : "Ampliación"} · {REQUEST_STATUS_LABEL[r.status]}
        </span>
      </div>
      <p className="-mt-4 text-sm text-muted">Recibida el {fecha(r.created_at)}</p>

      <section className="card p-5">
        <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 text-sm">
          {rows
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted">{k}</dt>
                <dd className="whitespace-pre-wrap break-words">{v}</dd>
              </div>
            ))}
        </dl>
      </section>

      <RequestActions id={r.id} kind={r.kind} status={r.status} ownerId={r.owner_id} />
    </div>
  );
}
