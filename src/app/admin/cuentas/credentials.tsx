"use client";

import { useState } from "react";
import { Copy } from "lucide-react";

/** Datos de acceso para entregar al cliente. La clave se muestra solo esta vez. */
export function Credentials({ email, password, loginUrl }: { email: string; password: string; loginUrl: string }) {
  const [copied, setCopied] = useState(false);
  const message = `Acceso a Petrus QR\n\nEntra en: ${loginUrl}\nCorreo: ${email}\nClave temporal: ${password}\n\nAl entrar por primera vez te pediremos cambiar la clave.`;

  return (
    <div className="rounded-xl border border-ok/40 bg-green-50 p-4 text-sm">
      <p className="mb-2 font-semibold text-ok">Datos de acceso. Cópialos ahora: la clave no se vuelve a mostrar.</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-mono">
        <dt className="text-muted">Entrar</dt>
        <dd className="break-all">{loginUrl}</dd>
        <dt className="text-muted">Correo</dt>
        <dd className="break-all">{email}</dd>
        <dt className="text-muted">Clave</dt>
        <dd className="select-all text-base font-semibold">{password}</dd>
      </dl>
      <button
        type="button"
        className="btn mt-3"
        onClick={async () => {
          await navigator.clipboard.writeText(message);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        <Copy size={15} /> {copied ? "Copiado ✓" : "Copiar mensaje para el cliente"}
      </button>
    </div>
  );
}
