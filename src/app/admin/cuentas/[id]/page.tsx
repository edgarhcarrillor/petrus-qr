import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireSuperadmin, type Account } from "@/lib/account";
import {
  addDays,
  daysOverdue,
  fechaCorta,
  GRACE_DAYS,
  HOLD_AFTER_DAYS,
  monthsOwed,
  packageLabel,
  phaseOf,
  renewal,
  todayCL,
} from "@/lib/billing";
import { createAdminClient } from "@/lib/supabase/admin";
import { PhaseBadge } from "../phase-badge";
import { EditAccountForm, PaymentForm, ResetPasswordButton } from "./forms";

export const metadata = { title: "Cuenta" };

type Payment = {
  id: number;
  paid_on: string;
  months: number;
  period_from: string;
  period_to: string;
  amount_clp: number | null;
  note: string | null;
};

const clp = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP" });

export default function CuentaPage(props: PageProps<"/admin/cuentas/[id]">) {
  return (
    <>
      <Link href="/admin/cuentas" className="text-sm text-muted hover:underline">
        ← Cuentas
      </Link>
      <Suspense fallback={<p className="mt-4 text-muted">Cargando…</p>}>
        <Detail params={props.params} />
      </Suspense>
    </>
  );
}

async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  await requireSuperadmin();
  const db = createAdminClient();

  const [accRes, payRes, qrRes] = await Promise.all([
    db.from("accounts").select("*").eq("owner_id", id).eq("is_superadmin", false).maybeSingle(),
    db.from("account_payments").select("*").eq("owner_id", id).order("created_at", { ascending: false }),
    db.from("qr_codes").select("id, title, slug, is_active").eq("owner_id", id).order("created_at"),
  ]);
  const a = accRes.data as Account | null;
  if (!a) notFound();
  const payments = (payRes.data ?? []) as Payment[];
  const qrs = qrRes.data ?? [];

  const today = todayCL();
  const phase = phaseOf(a, today);
  const late = daysOverdue(a, today);
  const owed = monthsOwed(a, today);
  const next12 = renewal(a.paid_until, 12, today);

  return (
    <div className="mt-2 flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{a.company}</h1>
        <PhaseBadge phase={phase} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card flex flex-col gap-3 p-5">
          <h2 className="font-semibold">Estado</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-muted">Usuario</dt>
            <dd className="break-all">{a.contact_email ?? "—"}</dd>
            <dt className="text-muted">Paquete</dt>
            <dd>
              {packageLabel(a.max_qr)} · usa {qrs.length}
            </dd>
            <dt className="text-muted">Pagado hasta</dt>
            <dd>{a.paid_until ? fechaCorta(a.paid_until) : "Sin vencimiento"}</dd>
            {a.paid_until && late !== null && late > 0 && (
              <>
                <dt className="text-muted">Atraso</dt>
                <dd className="text-danger">
                  {late} días · {owed} {owed === 1 ? "mes" : "meses"} por cobrar
                </dd>
              </>
            )}
            {a.paid_until && (
              <>
                <dt className="text-muted">Solo lectura desde</dt>
                <dd>{fechaCorta(addDays(a.paid_until, GRACE_DAYS + 1))}</dd>
                <dt className="text-muted">Espera en visor desde</dt>
                <dd>{fechaCorta(addDays(a.paid_until, HOLD_AFTER_DAYS + 1))}</dd>
              </>
            )}
            <dt className="text-muted">Clave</dt>
            <dd>{a.must_change_password ? "Temporal (aún no la cambia)" : "Propia"}</dd>
          </dl>
          <ResetPasswordButton ownerId={a.owner_id} />
        </section>

        <section className="card flex flex-col gap-3 p-5">
          <h2 className="font-semibold">Registrar pago</h2>
          <p className="text-sm text-muted">
            El periodo nuevo parte donde terminó el anterior
            {a.paid_until ? ` (${fechaCorta(a.paid_until)})` : ""}, no el día del pago. Así los meses caídos
            quedan cobrados. Con 12 meses queda pagado hasta el <strong>{fechaCorta(next12.to)}</strong>.
          </p>
          <PaymentForm ownerId={a.owner_id} today={today} />
        </section>
      </div>

      <section className="card p-5">
        <h2 className="mb-3 font-semibold">Paquete y datos</h2>
        <EditAccountForm account={a} />
      </section>

      <section className="card">
        <h2 className="border-b border-line p-5 font-semibold">Pagos</h2>
        {!payments.length ? (
          <p className="p-5 text-sm text-muted">Sin pagos registrados.</p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-2 p-4">
                <span>
                  <span className="font-medium">
                    {p.months} {p.months === 1 ? "mes" : "meses"}
                  </span>{" "}
                  · {fechaCorta(p.period_from)} → {fechaCorta(p.period_to)}
                  {p.note && <span className="block text-muted">{p.note}</span>}
                </span>
                <span className="text-right text-muted">
                  {p.amount_clp !== null && <span className="block text-fg">{clp.format(p.amount_clp)}</span>}
                  pagado el {fechaCorta(p.paid_on)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2 className="border-b border-line p-5 font-semibold">Planos del cliente</h2>
        {!qrs.length ? (
          <p className="p-5 text-sm text-muted">Aún no crea planos.</p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {qrs.map((q) => (
              <li key={q.id} className="flex justify-between gap-2 p-4">
                <span className="truncate">{q.title}</span>
                <a href={`/v/${q.slug}`} target="_blank" rel="noreferrer" className="shrink-0 text-brand hover:underline">
                  /q/{q.slug}
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
