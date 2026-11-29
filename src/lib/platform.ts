import "server-only";
import type { Account } from "@/lib/account";
import { daysOverdue, monthsOwed, phaseOf, todayCL, type Phase } from "@/lib/billing";
import { createAdminClient } from "@/lib/supabase/admin";

export type AccountRow = Account & { phase: Phase; late: number | null; owed: number; used: number };

/** Cuentas de clientes (sin superadmin) con su estado de pago y planos usados. Solo superadmin. */
export async function loadClientAccounts() {
  const db = createAdminClient();
  const [accRes, qrRes] = await Promise.all([
    db.from("accounts").select("*").eq("is_superadmin", false).order("paid_until", { ascending: true }),
    db.from("qr_codes").select("owner_id"),
  ]);
  if (accRes.error) throw new Error(accRes.error.message);

  const used = new Map<string, number>();
  for (const q of qrRes.data ?? []) used.set(q.owner_id, (used.get(q.owner_id) ?? 0) + 1);

  const today = todayCL();
  const rows: AccountRow[] = (accRes.data as Account[]).map((a) => ({
    ...a,
    phase: phaseOf(a, today),
    late: daysOverdue(a, today),
    owed: monthsOwed(a, today),
    used: used.get(a.owner_id) ?? 0,
  }));

  const active = rows.filter((r) => r.status === "activa");
  return {
    rows,
    pending: rows.filter((r) => r.status === "pendiente"),
    overdue: active.filter((r) => r.phase !== "al_dia").sort((a, b) => (b.late ?? 0) - (a.late ?? 0)),
    soon: active.filter((r) => r.phase === "al_dia" && r.late !== null && r.late > -30),
    ok: active.filter((r) => r.phase === "al_dia" && (r.late === null || r.late <= -30)),
  };
}
