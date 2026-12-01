import { Suspense } from "react";
import { requireSuperadmin } from "@/lib/account";
import { getPricing } from "@/lib/pricing-store";
import { PricingEditor } from "./pricing-editor";

export const metadata = { title: "Precios" };

export default function PreciosPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Precios</h1>
      <p className="mb-6 max-w-2xl text-sm text-muted">
        Lo que guardes aquí se ve de inmediato en la página de cotización y se usa para lo que se contrate desde ahora.
        Las cuentas y cotizaciones ya creadas mantienen el monto que se les ofreció. Valores netos, sin IVA.
      </p>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Editor />
      </Suspense>
    </>
  );
}

async function Editor() {
  await requireSuperadmin();
  return <PricingEditor initial={await getPricing()} />;
}
