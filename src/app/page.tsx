import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
  BellRing,
  Building2,
  ClipboardCheck,
  FileUp,
  Printer,
  QrCode,
  Search,
  ShieldCheck,
  Smartphone,
  Stamp,
} from "lucide-react";
import { Brand } from "@/components/brand";
import { SiteFooter } from "@/components/site-footer";
import { clp } from "@/lib/pricing";
import { getPricing } from "@/lib/pricing-store";
import { LeadForm } from "./lead-form";
import { RefLink, ShareButton } from "./share-button";

export const metadata: Metadata = {
  title: "Petrus QR · Planos de tableros en el teléfono",
  description:
    "Un QR en cada tablero o gabinete: el técnico escanea y ve el plano vigente en su teléfono, sin descargar el archivo. Busca marquillas y reporta problemas desde terreno.",
  robots: { index: true, follow: true },
};

const STEPS = [
  { icon: FileUp, title: "Sube el plano", text: "PDF de varias hojas, imagen, texto o un enlace. Desde el panel, en minutos." },
  { icon: Printer, title: "Pega el QR una sola vez", text: "En el tablero, gabinete o sala. El QR impreso no cambia nunca." },
  {
    icon: Smartphone,
    title: "El técnico escanea",
    text: "Ve el plano vigente en su teléfono, con zoom. Si actualizas el plano, el mismo QR muestra la nueva versión.",
  },
];

const FEATURES = [
  {
    icon: ShieldCheck,
    title: "Se ve, no se descarga",
    text: "El técnico ve imágenes con marca de agua y enlaces que vencen. El PDF original nunca sale de tu cuenta.",
  },
  {
    icon: Search,
    title: "Buscador de marquillas",
    text: "En planos eléctricos, escribe «Q1» o «503» y el plano te lleva a la marquilla, con su origen y destino.",
  },
  {
    icon: BellRing,
    title: "Avisos desde terreno",
    text: "El técnico reporta una falla o un plano desactualizado con foto y marquilla. Te llega al panel con su estado.",
  },
  {
    icon: Stamp,
    title: "Tu logo en el QR",
    text: "Tu marca al centro de cada QR que instalas en tus clientes.",
  },
  {
    icon: Building2,
    title: "Hecho para integradoras",
    text: "Una suscripción para todos los planos que administras, ordenados por cliente o instalación.",
  },
  {
    icon: ClipboardCheck,
    title: "Mantenciones por tablero",
    text: "Asigna mantenimiento menor, medio o mayor. El técnico lo cierra en el QR con fotos de antes y después, y ves cuánto tardó.",
  },
];

async function FromPrice() {
  const p = await getPricing();
  const first = p.tiers[0];
  if (!first) return null;
  return (
    <p className="text-muted">
      Desde <strong className="text-fg">{clp(first.monthly)} + IVA al mes</strong> hasta {first.maxQr} planos, con
      descuento si pagas uno, tres o cinco años por adelantado.
    </p>
  );
}

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between px-4">
          <Brand />
          <nav className="flex items-center gap-1">
            <Suspense fallback={<a href="/cotizar" className="btn border-transparent text-muted">Precios</a>}>
              <RefLink href="/cotizar" className="btn border-transparent text-muted">
                Precios
              </RefLink>
            </Suspense>
            <Link href="/admin" className="btn border-transparent text-muted">
              Entrar
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {/* Portada */}
        <section className="mx-auto grid w-full max-w-5xl items-center gap-10 px-4 py-14 md:grid-cols-[1.2fr_1fr] md:py-20">
          <div className="flex flex-col gap-6">
            <p className="text-sm font-semibold text-brand">Petrus QR · duro como la roca</p>
            <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
              El plano del tablero,
              <br />
              <span className="text-brand">en el teléfono del técnico.</span>
            </h1>
            <p className="max-w-xl text-lg text-muted">
              Un QR en cada tablero o gabinete. Quien lo escanea ve el plano vigente al instante, sin descargar el
              archivo. Tú lo actualizas desde el panel y el QR impreso sigue sirviendo para siempre.
            </p>
            <div className="flex flex-wrap gap-2">
              <Suspense fallback={<a href="/cotizar" className="btn btn-primary">Cotiza tu paquete</a>}>
                <RefLink href="/cotizar" className="btn btn-primary">
                  Cotiza tu paquete
                </RefLink>
              </Suspense>
              <a href="#contacto" className="btn">
                Quiero que me contacten
              </a>
            </div>
          </div>
          <PhoneMock />
        </section>

        {/* Cómo funciona */}
        <section className="border-y border-line bg-surface">
          <div className="mx-auto w-full max-w-5xl px-4 py-14">
            <h2 className="text-2xl font-semibold">Cómo funciona</h2>
            <ol className="mt-6 grid gap-4 md:grid-cols-3">
              {STEPS.map((s, i) => (
                <li key={s.title} className="flex gap-4 rounded-2xl border border-line p-5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand text-white">
                    <s.icon size={18} />
                  </span>
                  <div>
                    <p className="font-semibold">
                      {i + 1}. {s.title}
                    </p>
                    <p className="mt-1 text-sm text-muted">{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Funciones */}
        <section className="mx-auto w-full max-w-5xl px-4 py-14">
          <h2 className="text-2xl font-semibold">Pensado para el trabajo en terreno</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="card p-5">
                <f.icon size={22} className="text-brand" />
                <p className="mt-3 font-semibold">{f.title}</p>
                <p className="mt-1 text-sm text-muted">{f.text}</p>
              </div>
            ))}
          </div>
          <div className="mt-8 flex flex-col items-start gap-3 rounded-2xl bg-brand/5 p-6 sm:flex-row sm:items-center sm:justify-between">
            <Suspense fallback={null}>
              <FromPrice />
            </Suspense>
            <Suspense fallback={<a href="/cotizar" className="btn btn-primary shrink-0">Ver precios</a>}>
              <RefLink href="/cotizar" className="btn btn-primary shrink-0">
                Arma tu paquete
              </RefLink>
            </Suspense>
          </div>
        </section>

        {/* Contacto y compartir */}
        <section id="contacto" className="border-t border-line bg-surface">
          <div className="mx-auto grid w-full max-w-5xl gap-8 px-4 py-14 md:grid-cols-[1fr_1.4fr]">
            <div className="flex flex-col gap-4">
              <h2 className="text-2xl font-semibold">¿Lo quieres en tus tableros?</h2>
              <p className="text-muted">
                Déjanos tus datos y te mostramos cómo se vería con tus propios planos. Sin compromiso.
              </p>
              <div className="rounded-2xl border border-line p-5">
                <p className="flex items-center gap-2 font-semibold">
                  <QrCode size={18} className="text-brand" /> ¿Lo viste en un tablero?
                </p>
                <p className="mt-1 text-sm text-muted">
                  Compártelo con tu jefe o con quien administra los planos en tu empresa.
                </p>
                <Suspense fallback={null}>
                  <ShareButton className="btn mt-3" />
                </Suspense>
              </div>
            </div>
            <Suspense fallback={<div className="card h-96" />}>
              <LeadForm />
            </Suspense>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

/** Ilustración: teléfono mostrando un plano con una marquilla resaltada. */
function PhoneMock() {
  return (
    <div aria-hidden="true" className="mx-auto w-60 rounded-[2.2rem] border-[10px] border-neutral-900 bg-neutral-900 shadow-2xl">
      <div className="overflow-hidden rounded-[1.5rem] bg-neutral-800">
        <div className="flex items-center justify-between bg-neutral-900 px-3 py-2 text-[10px] text-white">
          <span className="font-semibold">Tablero TG-01 · Sala UPS</span>
          <span className="rounded-full bg-amber-400 px-2 py-0.5 font-semibold text-neutral-900">Reportar</span>
        </div>
        <div className="m-2 rounded-md bg-white p-1.5 text-[9px] text-neutral-900 shadow">
          <div className="mb-1.5 flex items-center gap-1 rounded bg-neutral-100 px-1.5 py-1 text-neutral-500">
            <Search size={9} /> Q1
          </div>
          <svg viewBox="0 0 200 230" className="w-full">
            <g fill="none" stroke="#0f1b2d" strokeWidth="1.2">
              <rect x="8" y="8" width="184" height="214" rx="2" />
              <line x1="100" y1="20" x2="100" y2="60" />
              <line x1="30" y1="60" x2="170" y2="60" strokeWidth="2.4" />
              {[40, 80, 120, 160].map((x) => (
                <g key={x}>
                  <line x1={x} y1="60" x2={x} y2="95" />
                  <rect x={x - 8} y="95" width="16" height="24" />
                  <line x1={x} y1="119" x2={x} y2="160" />
                </g>
              ))}
              <rect x="20" y="175" width="160" height="35" strokeDasharray="3 2" />
            </g>
            <g fontSize="8" fill="#0f1b2d" fontFamily="monospace">
              <text x="106" y="30">TG-01</text>
              <text x="30" y="132">Q1</text>
              <text x="70" y="132">Q2</text>
              <text x="110" y="132">Q3</text>
              <text x="150" y="132">Q4</text>
              <text x="26" y="195">UPS 10 kVA</text>
            </g>
            <rect x="26" y="89" width="28" height="48" fill="rgba(239,68,68,0.12)" stroke="#ef4444" strokeWidth="2" rx="2" />
          </svg>
        </div>
        <div className="mx-auto mb-3 mt-1 w-fit rounded-full bg-black/70 px-3 py-1 text-[9px] text-white">− ⤢ + · 1 / 3</div>
      </div>
    </div>
  );
}
