import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Brand } from "@/components/brand";
import { SiteFooter } from "@/components/site-footer";
import { getPricing } from "@/lib/pricing-store";
import { QuoteBuilder } from "./quote-builder";

export const metadata: Metadata = {
  title: "Cotiza tu paquete",
  description: "Planos interactivos con QR para tableros y gabinetes. Arma tu paquete de Petrus QR.",
  robots: { index: true, follow: true },
};

async function Builder() {
  return <QuoteBuilder pricing={await getPricing()} />;
}

export default function CotizarPage() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4">
          <Link href="/">
            <Brand />
          </Link>
          <Link href="/login" className="btn border-transparent text-muted">
            Entrar
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10">
        <div className="mb-8 max-w-2xl">
          <p className="text-sm font-semibold text-brand">Petrus QR para integradoras · duro como la roca</p>
          <h1 className="mt-1.5 text-3xl font-semibold tracking-tight sm:text-4xl">Arma tu paquete</h1>
          <p className="mt-2 text-muted">
            Una sola suscripción por el total de planos activos que administras entre tus clientes. Tu personal
            autorizado ve los planos escaneando el QR, sin costo adicional.
          </p>
        </div>
        <Suspense fallback={<p className="text-muted">Cargando…</p>}>
          <Builder />
        </Suspense>
      </main>
      <SiteFooter />
    </div>
  );
}
