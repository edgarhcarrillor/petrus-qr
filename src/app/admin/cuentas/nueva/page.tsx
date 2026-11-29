import Link from "next/link";
import { Suspense } from "react";
import { requireSuperadmin } from "@/lib/account";
import { todayCL } from "@/lib/billing";
import { NewAccountForm } from "./new-account-form";

export const metadata = { title: "Nueva cuenta" };

export default function NuevaCuentaPage() {
  return (
    <div className="mx-auto max-w-xl">
      <Link href="/admin/cuentas" className="text-sm text-muted hover:underline">
        ← Cuentas
      </Link>
      <h1 className="mb-1 mt-2 text-2xl font-semibold">Nueva cuenta</h1>
      <p className="mb-6 text-muted">
        Créala cuando el pago esté hecho. Se genera una clave temporal que el cliente cambia al entrar
        por primera vez.
      </p>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Gate />
      </Suspense>
    </div>
  );
}

async function Gate() {
  await requireSuperadmin();
  return <NewAccountForm today={todayCL()} />;
}
