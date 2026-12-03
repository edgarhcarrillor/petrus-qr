"use client";

import { startTransition, useActionState, useState, useTransition } from "react";
import { ArrowRightLeft } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { cancelTransfer, offerTransfer } from "../../transfer-actions";

type Pending = { id: string; company: string; code: string; since: string };

/**
 * Transferir el QR a otra cuenta (ej. el cliente contrató Petrus QR y se le
 * pasa el QR que le instalamos). Pide código + correo de la cuenta destino y
 * confirma antes de enviar. Queda pendiente hasta que la otra cuenta acepte.
 */
export function TransferCard({ qrId, title, pending, readOnly }: { qrId: string; title: string; pending: Pending | null; readOnly: boolean }) {
  const [result, action, sending] = useActionState(offerTransfer.bind(null, qrId), null);
  const [ask, setAsk] = useState<FormData | null>(null);
  const [cancelling, startCancel] = useTransition();
  const [cancelError, setCancelError] = useState<string | null>(null);

  return (
    <div className="card flex flex-col gap-3 p-5">
      <h2 className="flex items-center gap-2 font-semibold">
        <ArrowRightLeft size={17} /> Transferir a otra cuenta
      </h2>

      {pending ? (
        <>
          <p className="text-sm">
            Transferencia pendiente a <strong>{pending.company}</strong> ({pending.code}) desde el {pending.since}. El QR
            sigue en tu cuenta hasta que la acepten.
          </p>
          {cancelError && <p className="text-sm text-danger">{cancelError}</p>}
          <button
            type="button"
            className="btn self-start"
            disabled={cancelling}
            onClick={() =>
              startCancel(async () => {
                const r = await cancelTransfer(pending.id);
                setCancelError(r.ok ? null : r.error);
              })
            }
          >
            {cancelling ? "Cancelando…" : "Cancelar transferencia"}
          </button>
        </>
      ) : result?.ok ? (
        <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-ok">{result.message}</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setAsk(new FormData(e.currentTarget));
          }}
          className="flex flex-col gap-3"
        >
          <p className="text-sm text-muted">
            Pasa este QR a otra cuenta con todo su historial, avisos y escaneos. El QR impreso sigue funcionando igual.
            Pídele a la otra cuenta su <strong>código</strong> (está en su «Mi cuenta») y su <strong>correo de acceso</strong>.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="field">
              <span>Código de la cuenta</span>
              <input name="code" required maxLength={20} placeholder="PQ-1001" autoCapitalize="characters" autoCorrect="off" />
            </label>
            <label className="field">
              <span>Correo de acceso</span>
              <input name="email" type="email" required maxLength={200} />
            </label>
          </div>
          {result && !result.ok && <p className="text-sm text-danger">{result.error}</p>}
          <button className="btn self-start" disabled={readOnly || sending}>
            {sending ? "Enviando…" : "Transferir QR"}
          </button>
        </form>
      )}

      {ask && (
        <ConfirmDialog
          title={`¿Transferir «${title}»?`}
          confirmLabel="Sí, enviar transferencia"
          pending={sending}
          onCancel={() => setAsk(null)}
          onConfirm={() => {
            const fd = ask;
            setAsk(null);
            startTransition(() => action(fd));
          }}
        >
          <p>
            Cuando la cuenta <strong className="text-fg">{String(ask.get("code")).toUpperCase()}</strong> acepte, el QR{" "}
            <strong className="text-fg">dejará de estar en tu cuenta</strong> junto con sus planos, versiones, avisos y
            estadísticas. Ya no podrás editarlo.
          </p>
          <p>El QR impreso sigue funcionando: mostrará lo que publique la nueva cuenta.</p>
          <p>Mientras no la acepten, puedes cancelarla.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
