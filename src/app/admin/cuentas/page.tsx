import Link from "next/link";
import { Suspense } from "react";
import { Plus } from "lucide-react";
import { requireSuperadmin } from "@/lib/account";
import { loadClientAccounts } from "@/lib/platform";
import { Group, Tile } from "./account-list";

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

async function AccountList() {
  await requireSuperadmin();
  const { rows, pending, overdue, soon, ok } = await loadClientAccounts();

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
      <Group title="Pendientes de pago (sin activar)" rows={pending} />
      <Group title="Requieren pago" rows={overdue} empty="Nadie tiene pagos pendientes." />
      <Group title="Vencen en los próximos 30 días" rows={soon} empty="Ninguna cuenta vence pronto." />
      <Group title="Al día" rows={ok} />
    </div>
  );
}
