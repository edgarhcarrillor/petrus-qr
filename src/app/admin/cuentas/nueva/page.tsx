import Link from "next/link";
import { Suspense } from "react";
import { requireSuperadmin } from "@/lib/account";
import { todayCL } from "@/lib/billing";
import { getRequest } from "@/lib/requests";
import { NewAccountForm } from "./new-account-form";

export const metadata = { title: "Nueva cuenta" };

export default function NuevaCuentaPage(props: PageProps<"/admin/cuentas/nueva">) {
  return (
    <div className="mx-auto max-w-xl">
      <Link href="/admin/cuentas" className="text-sm text-muted hover:underline">
        ← Cuentas
      </Link>
      <h1 className="mb-1 mt-2 text-2xl font-semibold">Nueva cuenta</h1>
      <p className="mb-6 text-muted">
        Lo normal es crearla <strong>pendiente de pago</strong>: el cliente recibe su acceso recién cuando confirmes el
        pago en la ficha de la cuenta.
      </p>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Gate searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Gate({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireSuperadmin();
  const sp = await searchParams;
  const id = typeof sp.solicitud === "string" ? sp.solicitud : "";
  const req = id ? await getRequest(id) : null;
  const usable = req && req.kind === "nueva" && req.status === "pendiente" ? req : null;
  return <NewAccountForm today={todayCL()} request={usable} />;
}
