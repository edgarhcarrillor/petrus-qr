import Link from "next/link";
import { fechaCorta, packageLabel } from "@/lib/billing";
import { accountCode } from "@/lib/account-code";
import type { AccountRow } from "@/lib/platform";
import { PhaseBadge } from "./phase-badge";

export function Tile({ n, label, tone }: { n: number; label: string; tone: "danger" | "warn" | "ok" }) {
  const color = tone === "danger" ? "text-danger" : tone === "warn" ? "text-warn-fg" : "text-ok";
  return (
    <div className="card p-4 text-center">
      <p className={`text-2xl font-semibold ${n ? color : ""}`}>{n}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  );
}

export function Group({ title, rows, empty }: { title: string; rows: AccountRow[]; empty?: string }) {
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
                  <span className="block truncate font-medium">
                    {r.company} <span className="ml-1 font-mono text-xs font-normal text-muted">{accountCode(r.account_no)}</span>
                  </span>
                  <span className="block truncate text-sm text-muted">
                    {r.contact_email ?? "—"} · {packageLabel(r.max_qr)} · usa {r.used}
                  </span>
                </span>
                <span className="text-right text-sm">
                  <span className="block">{r.status === "pendiente" ? "Esperando pago" : r.paid_until ? `Vence ${fechaCorta(r.paid_until)}` : "Sin vencimiento"}</span>
                  <span className="block text-muted">
                    {r.late !== null && r.late > 0
                      ? `${r.late} días de atraso · ${r.owed} ${r.owed === 1 ? "mes" : "meses"} por cobrar`
                      : r.late !== null && r.late > -30
                        ? r.late === 0 ? "vence hoy" : `en ${-r.late} días`
                        : ""}
                  </span>
                </span>
                {r.status === "pendiente" ? (
                  <span className="rounded-full bg-warn-bg px-2 py-0.5 text-xs font-medium text-warn-fg">Pendiente de pago</span>
                ) : (
                  <PhaseBadge phase={r.phase} />
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
