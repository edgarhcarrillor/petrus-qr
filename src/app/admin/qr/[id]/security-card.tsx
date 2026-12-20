"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { fecha } from "@/lib/format";
import { replaceQrCode } from "../../actions";

export type RetiredCode = { slug: string; retired_at: string; hits: number; last_hit_at: string | null };

/**
 * QR comprometido: reemplazar el código impreso por uno nuevo. Muestra los
 * códigos retirados y cuántas veces se siguen escaneando.
 */
export function SecurityCard({
  qrId,
  recentReports,
  retired,
  readOnly,
}: {
  qrId: string;
  /** Avisos de las últimas 24 h (sin spam). */
  recentReports: number;
  retired: RetiredCode[];
  readOnly: boolean;
}) {
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function confirm() {
    setError(null);
    start(async () => {
      const r = await replaceQrCode(qrId);
      if (!r.ok) return setError(r.error);
      setAsk(false);
      router.refresh();
    });
  }

  return (
    <div id="seguridad" className="card flex flex-col gap-3 p-4">
      <p className="flex items-center gap-2 font-semibold">
        <ShieldAlert size={17} className="text-muted" /> Seguridad del QR
      </p>
      {recentReports >= 5 && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-danger">
          {recentReports} avisos en las últimas 24 horas. Si no son reales, puede que el código haya circulado.
        </p>
      )}
      <p className="text-sm text-muted">
        ¿El código salió de la operación (se compartió una foto, se publicó)? Reemplázalo por uno nuevo: se mantienen
        los planos, el historial, los tableros, los avisos y los trabajos.
      </p>
      {!readOnly && (
        <button type="button" className="btn btn-danger" onClick={() => setAsk(true)}>
          Reemplazar QR
        </button>
      )}

      {retired.length > 0 && (
        <div className="border-t border-line pt-3">
          <p className="mb-1 text-xs font-medium text-muted">Códigos retirados</p>
          <ul className="flex flex-col gap-1 text-xs">
            {retired.map((r) => (
              <li key={r.slug}>
                <span className="font-mono">{r.slug}</span>
                <span className="text-muted"> · retirado {fecha(r.retired_at)}</span>
                <span className={r.hits ? "block text-danger" : "block text-muted"}>
                  {r.hits
                    ? `Escaneado ${r.hits} ${r.hits === 1 ? "vez" : "veces"} después${r.last_hit_at ? ` (último: ${fecha(r.last_hit_at)})` : ""}`
                    : "Nadie lo ha escaneado desde entonces"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {ask && (
        <ConfirmDialog
          title="¿Reemplazar el código de este QR?"
          confirmLabel="Sí, generar QR nuevo"
          danger
          typeToConfirm="reemplazar"
          pending={pending}
          error={error}
          onCancel={() => setAsk(false)}
          onConfirm={confirm}
        >
          <p>
            El QR impreso actual <strong>deja de funcionar de inmediato</strong>: al escanearlo dirá «Este QR fue
            reemplazado» y no mostrará el plano ni permitirá reportar.
          </p>
          <p>
            Después tienes que <strong>descargar el QR nuevo, imprimirlo y pegarlo en todos los tableros</strong> que
            usan este plano.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
