import Link from "next/link";
import { Plus, Users } from "lucide-react";
import { addDays, fechaCorta, todayCL } from "@/lib/billing";
import { daysAgoIso } from "@/lib/format";
import { loadClientAccounts } from "@/lib/platform";
import { countOpenRequests } from "@/lib/requests";
import { createAdminClient } from "@/lib/supabase/admin";
import { Group } from "./cuentas/account-list";

const clp = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
const num = new Intl.NumberFormat("es-CL");

/**
 * Inicio del superadmin: estado del negocio en una pantalla.
 * La cuenta principal no tiene QR propios; administra a los clientes.
 * Llamar solo después de requireSuperadmin().
 */
export async function PlatformDashboard() {
  const db = createAdminClient();
  const today = todayCL();
  const since30 = daysAgoIso(30);
  const yearAgo = addDays(today, -365);

  const [{ rows, pending, overdue, soon }, qrRes, scans30Res, scansTotalRes, recentScansRes, paymentsRes, openRequests] = await Promise.all([
    loadClientAccounts(),
    db.from("qr_codes").select("id, owner_id, current_version_id"),
    db.from("qr_scans").select("id", { count: "exact", head: true }).gte("scanned_at", since30),
    db.from("qr_scans").select("id", { count: "exact", head: true }),
    db.from("qr_scans").select("qr_id").gte("scanned_at", since30).limit(50000),
    db.from("account_payments").select("owner_id, paid_on, months, amount_clp").order("created_at", { ascending: false }).limit(500),
    countOpenRequests(),
  ]);

  const company = new Map(rows.map((r) => [r.owner_id, r.company]));
  const clientQrs = (qrRes.data ?? []).filter((q) => company.has(q.owner_id));
  const published = clientQrs.filter((q) => q.current_version_id).length;
  const capacity = rows.reduce((n, r) => n + r.max_qr, 0);

  // Escaneos de 30 días por cliente.
  const ownerOfQr = new Map((qrRes.data ?? []).map((q) => [q.id, q.owner_id]));
  const scansByOwner = new Map<string, number>();
  for (const s of recentScansRes.data ?? []) {
    const owner = ownerOfQr.get(s.qr_id);
    if (owner && company.has(owner)) scansByOwner.set(owner, (scansByOwner.get(owner) ?? 0) + 1);
  }
  const topClients = [...scansByOwner.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);

  const payments = paymentsRes.data ?? [];
  const income12 = payments
    .filter((p) => p.paid_on >= yearAgo)
    .reduce((n, p) => n + (p.amount_clp ?? 0), 0);
  const recentPayments = payments.slice(0, 5);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Panel de la plataforma</h1>
          <p className="text-sm text-muted">Resumen de Petrus QR al {fechaCorta(today)}</p>
        </div>
        <div className="flex gap-2">
          <Link href="/admin/cuentas" className="btn">
            <Users size={16} /> Cuentas
          </Link>
          <Link href="/admin/cuentas/nueva" className="btn btn-primary">
            <Plus size={16} /> Nueva cuenta
          </Link>
        </div>
      </div>

      {(openRequests > 0 || pending.length > 0) && (
        <div className="flex flex-col gap-2">
          {openRequests > 0 && (
            <Link href="/admin/solicitudes" className="rounded-xl bg-brand/10 px-4 py-3 text-sm font-medium text-brand hover:bg-brand/15">
              Tienes {openRequests} {openRequests === 1 ? "solicitud" : "solicitudes"} por atender →
            </Link>
          )}
          {pending.length > 0 && (
            <Link href="/admin/cuentas" className="rounded-xl bg-warn-bg px-4 py-3 text-sm font-medium text-warn-fg">
              {pending.length} {pending.length === 1 ? "cuenta espera" : "cuentas esperan"} la confirmación del pago →
            </Link>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat
          label="Clientes activos"
          value={num.format(rows.length - pending.length)}
          hint={`${num.format(rows.length - pending.length - overdue.length)} al día${pending.length ? ` · ${pending.length} por activar` : ""}`}
        />
        <Stat
          label="Requieren pago"
          value={num.format(overdue.length)}
          hint={soon.length ? `${soon.length} vencen en 30 días` : "Ninguna vence en 30 días"}
          alert={overdue.length > 0}
        />
        <Stat label="Ingresos 12 meses" value={clp.format(income12)} hint="Pagos registrados con monto" />
        <Stat
          label="Planos publicados"
          value={num.format(published)}
          hint={`${num.format(clientQrs.length)} creados de ${num.format(capacity)} contratados`}
        />
        <Stat label="Escaneos 30 días" value={num.format(scans30Res.count ?? 0)} hint={`${num.format(scansTotalRes.count ?? 0)} en total`} />
        <Stat
          label="Meses por cobrar"
          value={num.format(overdue.reduce((n, r) => n + r.owed, 0))}
          hint="Suma de meses caídos de las cuentas morosas"
          alert={overdue.length > 0}
        />
      </div>

      <Group title="Requieren pago" rows={overdue} empty="Nadie tiene pagos pendientes." />
      <Group title="Vencen en los próximos 30 días" rows={soon} empty="Ninguna cuenta vence pronto." />

      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <h2 className="mb-2 font-semibold">Clientes más activos · 30 días</h2>
          {!topClients.length ? (
            <p className="text-sm text-muted">Aún no hay escaneos de clientes.</p>
          ) : (
            <ul className="card divide-y divide-line text-sm">
              {topClients.map(([owner, n]) => (
                <li key={owner}>
                  <Link href={`/admin/cuentas/${owner}`} className="flex justify-between gap-3 p-4 hover:bg-bg">
                    <span className="truncate">{company.get(owner)}</span>
                    <span className="shrink-0 tabular-nums text-muted">{num.format(n)} escaneos</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section>
          <h2 className="mb-2 font-semibold">Pagos recientes</h2>
          {!recentPayments.length ? (
            <p className="text-sm text-muted">Sin pagos registrados.</p>
          ) : (
            <ul className="card divide-y divide-line text-sm">
              {recentPayments.map((p, i) => (
                <li key={i}>
                  <Link href={`/admin/cuentas/${p.owner_id}`} className="flex justify-between gap-3 p-4 hover:bg-bg">
                    <span className="min-w-0">
                      <span className="block truncate">{company.get(p.owner_id) ?? "—"}</span>
                      <span className="block text-muted">
                        {p.months} {p.months === 1 ? "mes" : "meses"} · {fechaCorta(p.paid_on)}
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums">{p.amount_clp !== null ? clp.format(p.amount_clp) : "—"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value, hint, alert = false }: { label: string; value: string; hint: string; alert?: boolean }) {
  return (
    <div className="card flex flex-col gap-1 p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
      <p className={`text-2xl font-semibold tabular-nums ${alert ? "text-danger" : ""}`}>{value}</p>
      <p className="text-xs text-muted">{hint}</p>
    </div>
  );
}
