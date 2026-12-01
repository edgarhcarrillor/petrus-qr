"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Check, Share2 } from "lucide-react";

/**
 * «Compartir Petrus QR»: el técnico que lo vio en terreno se lo manda a su
 * jefe o a su empresa. Conserva el QR de origen (?ref=) para saber de dónde llegó.
 */
export function ShareButton({ className = "btn" }: { className?: string }) {
  const ref = useSearchParams().get("ref") ?? "";
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = `${window.location.origin}/${ref ? `?ref=${encodeURIComponent(ref)}` : ""}`;
    const data = {
      title: "Petrus QR",
      text: "Planos de tableros y gabinetes en el teléfono con un QR. Mira cómo funciona:",
      url,
    };
    if (navigator.share) {
      try {
        await navigator.share(data);
        return;
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${data.text} ${url}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt("Copia este enlace:", url);
    }
  }

  return (
    <button type="button" onClick={share} className={className}>
      {copied ? <Check size={16} /> : <Share2 size={16} />}
      {copied ? "Enlace copiado" : "Compartir Petrus QR"}
    </button>
  );
}

/** Enlace que conserva el QR de origen (?ref=) para que la cotización lo registre. */
export function RefLink({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  const ref = useSearchParams().get("ref");
  return (
    <a href={ref ? `${href}?ref=${encodeURIComponent(ref)}` : href} className={className}>
      {children}
    </a>
  );
}
