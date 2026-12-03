import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireSuperadmin, type Account } from "@/lib/account";
import { accountCode } from "@/lib/account-code";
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
import { clp, TERM_LABEL } from "@/lib/pricing";
import { ActivateForm, ChangeEmailForm, EditAccountForm, PaymentForm, ResetPasswordButton } from "./forms";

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

  const [accRes, payRes, qrRes, quoteRes, userRes] = await Promise.all([
    db.from("accounts").select("*").eq("owner_id", id).eq("is_superadmin", false).maybeSingle(),
    db.from("account_payments").select("*").eq("owner_id", id).order("created_at", { ascending: false }),
    db.from("qr_codes").select("id, title, slug, is_active").eq("owner_id", id).order("created_at"),
    db.from("quote_requests").select("total_clp").eq("owner_id", id).eq("status", "cuenta_creada").order("created_at", { ascending: false }).limit(1),
    db.auth.admin.getUserById(id),
  ]);
  const loginEmail = userRes.data.user?.email ?? null;
  const a = accRes.data as Account | null;
  if (!a) notFound();
  const payments = (payRes.data ?? []) as Payment[];
  const qrs = qrRes.data ?? [];

  const today = todayCL();
  const phase = phaseOf(a, today);
  const late = daysOverdue(a, today);
  const owed = monthsOwed(a, today);
  const nextTerm = renewal(a.paid_until, a.term_months, today);
  const pending = a.status === "pendiente";
  const term = TERM_LABEL[a.term_months] ? { label: TERM_LABEL[a.term_months] } : null;
  const quoted = quoteRes.data?.[0]?.total_clp ?? null;

  return (
    <div className="mt-2 flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{a.company}</h1>
        <span className="rounded-md border border-line bg-surface px-2 py-0.5 font-mono text-sm" title="Código de cuenta (no cambia aunque cambie el correo)">
          {accountCode(a.account_no)}
        </span>
        {pending ? (
          <span className="rounded-full bg-warn-bg px-2 py-0.5 text-xs font-medium text-warn-fg">Pendiente de pago</span>
        ) : (
          <PhaseBadge phase={phase} />
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card flex flex-col gap-3 p-5">
          <h2 className="font-semibold">Estado</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-muted">Correo de acceso</dt>
            <dd className="break-all">{loginEmail ?? "—"}</dd>
            {a.contact_name && (
              <>
                <dt className="text-muted">Nombre</dt>
                <dd>{a.contact_name}</dd>
              </>
            )}
            <dt className="text-muted">Paquete</dt>
            <dd>
              {packageLabel(a.max_qr)} · usa {qrs.length}
            </dd>
            <dt className="text-muted">Plazo</dt>
            <dd>
              {term?.label ?? `${a.term_months} meses`}
              {a.discount_pct ? ` · −${a.discount_pct}%` : ""}
            </dd>
            <dt className="text-muted">Pagado hasta</dt>
            <dd>{pending ? "Aún no activa" : a.paid_until ? fechaCorta(a.paid_until) : "Sin vencimiento"}</dd>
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
          {!pending && <ResetPasswordButton ownerId={a.owner_id} />}
          <details className="mt-1 text-sm">
            <summary className="cursor-pointer text-brand">Cambiar correo de acceso</summary>
            <div className="mt-3">
              <ChangeEmailForm ownerId={a.owner_id} current={loginEmail} />
            </div>
          </details>
        </section>

        {pending ? (
          <section className="card flex flex-col gap-3 p-5">
            <h2 className="font-semibold">Activar con el pago</h2>
            <p className="text-sm text-muted">
              El cliente aún no puede entrar. Cuando verifiques el pago
              {quoted !== null ? <> (cotizado: <strong>{clp(quoted)} + IVA</strong>)</> : null}, actívala: el periodo de{" "}
              {term?.label ?? `${a.term_months} meses`} parte en la fecha de inicio y le enviamos su acceso.
            </p>
            <ActivateForm ownerId={a.owner_id} today={today} amount={quoted} />
          </section>
        ) : (
          <section className="card flex flex-col gap-3 p-5">
            <h2 className="font-semibold">Registrar pago</h2>
            <p className="text-sm text-muted">
              El periodo nuevo parte donde terminó el anterior
              {a.paid_until ? ` (${fechaCorta(a.paid_until)})` : ""}, no el día del pago. Así los meses caídos
              quedan cobrados. Renovando {term?.label.toLowerCase() ?? `${a.term_months} meses`} queda pagado hasta el{" "}
              <strong>{fechaCorta(nextTerm.to)}</strong>.
            </p>
            <PaymentForm ownerId={a.owner_id} today={today} months={a.term_months} />
          </section>
        )}
      </div>

      <section className="card p-5">
        <h2 className="mb-3 font-semibold">Contacto y facturación</h2>
        <p className="mb-3 text-xs text-muted">Los completa el cliente en «Mi cuenta».</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-muted">Contacto</dt>
          <dd>{[a.contact_name, a.contact_phone].filter(Boolean).join(" · ") || "—"}</dd>
          <dt className="text-muted">Documento</dt>
          <dd>{a.billing_type === "persona" ? "Boleta" : "Factura"}</dd>
          <dt className="text-muted">{a.billing_type === "persona" ? "Nombre" : "Razón social"}</dt>
          <dd>{a.billing_name ?? "—"}</dd>
          <dt className="text-muted">RUT</dt>
          <dd>{a.billing_rut ?? "—"}</dd>
          {a.billing_type === "empresa" && (
            <>
              <dt className="text-muted">Giro</dt>
              <dd>{a.billing_giro ?? "—"}</dd>
            </>
          )}
          <dt className="text-muted">Dirección</dt>
          <dd>{[a.billing_address, a.billing_comuna, a.billing_city].filter(Boolean).join(", ") || "—"}</dd>
          <dt className="text-muted">Enviar a</dt>
          <dd className="break-all">{a.billing_email ?? a.contact_email ?? "—"}</dd>
        </dl>
      </section>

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
                  {p.amount_clp !== null && <span className="block text-fg">{clp(p.amount_clp)}</span>}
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
