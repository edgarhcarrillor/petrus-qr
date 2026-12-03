"use client";

import { useState, useTransition } from "react";
import { ArrowRightLeft } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { acceptTransfer, rejectTransfer } from "./transfer-actions";

export type Incoming = { id: string; title: string; from: string; fromCode: string };

/** QR que otra cuenta quiere transferir a esta: aceptar o rechazar. */
export function IncomingTransfers({ items, free }: { items: Incoming[]; free: number | null }) {
  return (
    <section className="mb-6 flex flex-col gap-2">
      {items.map((t) => (
        <Item key={t.id} t={t} free={free} />
      ))}
    </section>
  );
}

function Item({ t, free }: { t: Incoming; free: number | null }) {
  const [ask, setAsk] = useState<"accept" | "reject" | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  if (done) return <p className="rounded-xl bg-green-50 px-4 py-3 text-sm text-ok">{done}</p>;

  function run(fn: () => Promise<{ ok: boolean; message?: string; error?: string }>, okText: string) {
    setError(null);
    start(async () => {
      const r = await fn();
      if (r.ok) {
        setAsk(null);
        setDone(r.message ?? okText);
      } else setError(r.error ?? "No se pudo completar");
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-brand/30 bg-brand/5 px-4 py-3">
      <ArrowRightLeft size={18} className="shrink-0 text-brand" />
      <p className="min-w-0 flex-1 text-sm">
        <strong>{t.from}</strong> ({t.fromCode}) quiere transferirte el QR <strong>«{t.title}»</strong>.
      </p>
      <div className="flex gap-2">
        <button type="button" className="btn btn-primary px-3 py-1.5" onClick={() => setAsk("accept")}>
          Aceptar
        </button>
        <button type="button" className="btn px-3 py-1.5" onClick={() => setAsk("reject")}>
          Rechazar
        </button>
      </div>

      {ask === "accept" && (
        <ConfirmDialog
          title={`¿Recibir el QR «${t.title}»?`}
          confirmLabel="Sí, recibir QR"
          pending={pending}
          error={error}
          onCancel={() => setAsk(null)}
          onConfirm={() => run(() => acceptTransfer(t.id), "QR recibido")}
        >
          <p>
            El QR pasa a tu cuenta con sus planos, versiones, avisos y estadísticas. Desde ahora{" "}
            <strong className="text-fg">tú decides qué muestra</strong> y {t.from} ya no podrá editarlo.
          </p>
          <p>
            Ocupa <strong className="text-fg">1 plano de tu paquete</strong>
            {free !== null ? ` (te quedan ${free})` : ""}. El QR impreso sigue funcionando igual.
          </p>
        </ConfirmDialog>
      )}
      {ask === "reject" && (
        <ConfirmDialog
          title={`¿Rechazar el QR «${t.title}»?`}
          confirmLabel="Rechazar"
          danger
          pending={pending}
          error={error}
          onCancel={() => setAsk(null)}
          onConfirm={() => run(() => rejectTransfer(t.id), "Transferencia rechazada")}
        >
          <p>El QR sigue en la cuenta de {t.from}, sin cambios. Le avisaremos que lo rechazaste.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
