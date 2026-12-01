"use client";

import { useEffect, useState } from "react";
import { Hourglass } from "lucide-react";
import { Brand } from "@/components/brand";
import { CONTACT_EMAIL, HOLD_SECONDS } from "@/lib/billing";
import type { SignedPage } from "@/lib/public-qr";
import { Viewer } from "./viewer";

type Content =
  | { kind: "pdf" | "image"; pages: SignedPage[]; searchable: boolean }
  | { kind: "text"; body: string }
  | { kind: "link"; linkUrl: string };

/**
 * Pantalla de espera cuando la cuenta del dueño del plano tiene un pago
 * pendiente (más de 30 días). Cuenta 2:30 y luego pide el contenido al
 * servidor, que verifica la espera con la ficha firmada.
 *
 * El mensaje no culpa a Petrus QR: deja claro que es un tema administrativo
 * del responsable del plano.
 */
export function HoldGate({
  slug,
  title,
  token,
  header,
}: {
  slug: string;
  title: string;
  token: string;
  header: React.ReactNode;
}) {
  const [left, setLeft] = useState(HOLD_SECONDS);
  const [content, setContent] = useState<Content | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const end = Date.now() + HOLD_SECONDS * 1000;
    const id = setInterval(() => {
      const s = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) clearInterval(id);
    }, 250);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (left > 0) return;
    let cancelled = false;
    (async () => {
      // Pequeño reintento por si el reloj del teléfono va adelantado.
      for (let i = 0; i < 6 && !cancelled; i++) {
        const res = await fetch(`/v/${encodeURIComponent(slug)}/contenido?t=${encodeURIComponent(token)}`);
        if (res.ok) {
          if (!cancelled) setContent((await res.json()) as Content);
          return;
        }
        if (res.status !== 425) break;
        await new Promise((r) => setTimeout(r, 2000));
      }
      if (!cancelled) setError("No se pudo cargar el plano. Recarga la página para intentarlo de nuevo.");
    })();
    return () => {
      cancelled = true;
    };
  }, [left, slug, token]);

  if (content?.kind === "pdf" || content?.kind === "image") {
    return (
      <>
        {header}
        <Viewer
          pages={content.pages}
          title={title}
          slug={slug}
          searchable={content.searchable}
          holdToken={token}
          skipSplash
        />
      </>
    );
  }
  if (content?.kind === "text") {
    return (
      <>
        {header}
        <main className="flex-1 overflow-y-auto bg-bg text-fg">
          <article className="mx-auto max-w-2xl whitespace-pre-wrap p-6 text-base leading-relaxed">
            {content.body}
          </article>
        </main>
      </>
    );
  }
  if (content?.kind === "link") {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
        <h1 className="text-xl font-semibold">{title}</h1>
        <a href={content.linkUrl} className="btn btn-primary mt-4" rel="noreferrer">
          Abrir enlace
        </a>
      </main>
    );
  }

  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, "0");
  const progress = 1 - left / HOLD_SECONDS;

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-5 p-6 text-center">
      <Brand dark variant="powered" height={56} label={false} priority className="mb-2" />
      <Hourglass size={32} className="text-amber-300" />
      <h1 className="max-w-md text-xl font-semibold">Este plano se abrirá en unos momentos</h1>
      <p className="max-w-md text-white/75">
        La cuenta del responsable de este plano tiene una <strong>regularización administrativa
        pendiente</strong>. Mientras se resuelve, el plano se muestra después de una breve espera.
      </p>

      <div className="w-full max-w-xs">
        <p className="mb-2 text-4xl font-semibold tabular-nums">
          {left > 0 ? `${mm}:${ss}` : "Abriendo…"}
        </p>
        <div className="h-2 overflow-hidden rounded-full bg-white/15">
          <div className="h-full bg-amber-300 transition-[width] duration-300" style={{ width: `${progress * 100}%` }} />
        </div>
      </div>

      {error ? (
        <p className="max-w-md text-sm text-red-300">{error}</p>
      ) : (
        <p className="max-w-md text-sm text-white/60">
          Gracias por tu paciencia. Mantén esta pantalla abierta. Cuando la cuenta se regularice,
          el plano se verá de inmediato, sin espera.
        </p>
      )}
      <p className="text-xs text-white/40">
        ¿Eres el responsable de este plano? Escribe a {CONTACT_EMAIL}
      </p>
    </main>
  );
}
