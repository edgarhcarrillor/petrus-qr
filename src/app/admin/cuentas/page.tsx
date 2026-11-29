import Link from "next/link";
import { Suspense } from "react";
import { Plus } from "lucide-react";
import { requireSuperadmin, type Account } from "@/lib/account";
import { daysOverdue, fechaCorta, monthsOwed, packageLabel, phaseOf, type Phase } from "@/lib/billing";
import { createAdminClient } from "@/lib/supabase/admin";
import { PhaseBadge } from "./phase-badge";

export const metadata = { title: "Cuentas" };

export default function CuentasPage() {
  return (
    <>
      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Cuentas de clientes</h1>
          <p className="text-sm text-muted">Paquetes, vencimientos y pagos.</p>
        </div>
        <Link href="/admin/cuentas/nueva" className="btn btn-primary">
          <Plus size={16} /> Nueva cuenta
        </Link>
      </div>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <AccountList />
      </Suspense>
    </>
  );
}

type Row = Account & { phase: Phase; late: number | null; owed: number; used: number };

async function AccountList() {
  await requireSuperadmin();
  const db = createAdminClient();
  const [accRes, qrRes] = await Promise.all([
    db.from("accounts").select("*").eq("is_superadmin", false).order("paid_until", { ascending: true }),
    db.from("qr_codes").select("owner_id"),
  ]);
  if (accRes.error) return <p className="text-danger">Error al cargar: {accRes.error.message}</p>;

  const used = new Map<string, number>();
  for (const q of qrRes.data ?? []) used.set(q.owner_id, (used.get(q.owner_id) ?? 0) + 1);

  const rows: Row[] = (accRes.data as Account[]).map((a) => ({
    ...a,
    phase: phaseOf(a),
    late: daysOverdue(a),
    owed: monthsOwed(a),
    used: used.get(a.owner_id) ?? 0,
  }));

  const overdue = rows.filter((r) => r.phase !== "al_dia").sort((a, b) => (b.late ?? 0) - (a.late ?? 0));
  const soon = rows.filter((r) => r.phase === "al_dia" && r.late !== null && r.late > -30);
  const ok = rows.filter((r) => r.phase === "al_dia" && (r.late === null || r.late <= -30));

  if (!rows.length) {
    return (
      <div className="card p-10 text-center text-muted">
        Aún no hay clientes. Crea el primero con <strong>Nueva cuenta</strong>.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-3 gap-3">
        <Tile n={overdue.length} label="requieren pago" tone="danger" />
        <Tile n={soon.length} label="vencen en 30 días" tone="warn" />
        <Tile n={ok.length} label="al día" tone="ok" />
      </div>
      <Group title="Requieren pago" rows={overdue} empty="Nadie tiene pagos pendientes." />
      <Group title="Vencen en los próximos 30 días" rows={soon} empty="Ninguna cuenta vence pronto." />
      <Group title="Al día" rows={ok} />
    </div>
  );
}

function Tile({ n, label, tone }: { n: number; label: string; tone: "danger" | "warn" | "ok" }) {
  const color = tone === "danger" ? "text-danger" : tone === "warn" ? "text-warn-fg" : "text-ok";
  return (
    <div className="card p-4 text-center">
      <p className={`text-2xl font-semibold ${n ? color : ""}`}>{n}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  );
}

function Group({ title, rows, empty }: { title: string; rows: Row[]; empty?: string }) {
  if (!rows.length && !empty) return null;
  return (
    <section>
      <h2 className="mb-2 font-semibold">{title}</h2>
      {!rows.length ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <ul className="card divide-y divide-line">
          {rows.map((r) => (
            <li key={r.owner_id}>
              <Link href={`/admin/cuentas/${r.owner_id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-4 hover:bg-bg">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{r.company}</span>
                  <span className="block truncate text-sm text-muted">
                    {r.contact_email ?? "—"} · {packageLabel(r.max_qr)} · usa {r.used}
                  </span>
                </span>
                <span className="text-right text-sm">
                  <span className="block">{r.paid_until ? `Vence ${fechaCorta(r.paid_until)}` : "Sin vencimiento"}</span>
                  <span className="block text-muted">
                    {r.late !== null && r.late > 0
                      ? `${r.late} días de atraso · ${r.owed} ${r.owed === 1 ? "mes" : "meses"} por cobrar`
                      : r.late !== null && r.late > -30
                        ? r.late === 0 ? "vence hoy" : `en ${-r.late} días`
                        : ""}
                  </span>
                </span>
                <PhaseBadge phase={r.phase} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
