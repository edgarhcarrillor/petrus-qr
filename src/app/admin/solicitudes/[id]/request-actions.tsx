"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { UserPlus } from "lucide-react";
import { activateUpgrade, discardRequest, type SimpleResult } from "../actions";

export function RequestActions({
  id,
  kind,
  status,
  ownerId,
}: {
  id: string;
  kind: "nueva" | "ampliacion";
  status: string;
  ownerId: string | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<SimpleResult | null>(null);

  const run = (fn: () => Promise<SimpleResult>, confirmText: string) => {
    if (!confirm(confirmText)) return;
    start(async () => {
      const r = await fn();
      setMsg(r);
      if (r.ok) router.refresh();
    });
  };

  if (status === "cuenta_creada" && ownerId) {
    return (
      <div className="card flex flex-wrap items-center justify-between gap-3 p-5">
        <p className="text-sm">La cuenta ya está creada y espera el pago. Actívala desde su ficha cuando lo confirmes.</p>
        <Link href={`/admin/cuentas/${ownerId}`} className="btn btn-primary">
          Ir a la cuenta
        </Link>
      </div>
    );
  }
  if (status !== "pendiente") return null;

  return (
    <div className="card flex flex-col gap-3 p-5">
      <div className="flex flex-wrap gap-2">
        {kind === "nueva" ? (
          <Link href={`/admin/cuentas/nueva?solicitud=${id}`} className="btn btn-primary">
            <UserPlus size={16} /> Crear cuenta con estos datos
          </Link>
        ) : (
          <button
            className="btn btn-primary"
            disabled={pending}
            onClick={() => run(() => activateUpgrade(id), "¿Confirmas que el pago llegó? Se activa de inmediato en la cuenta del cliente.")}
          >
            Pagado: activar
          </button>
        )}
        <button
          className="btn"
          disabled={pending}
          onClick={() => run(() => discardRequest(id), "¿Descartar esta solicitud?")}
        >
          Descartar
        </button>
      </div>
      {kind === "nueva" && (
        <p className="text-xs text-muted">
          La cuenta queda pendiente de pago: el cliente no puede entrar hasta que confirmes el pago en su ficha.
        </p>
      )}
      {msg && !msg.ok && <p className="text-sm text-danger">{msg.error}</p>}
      {msg?.ok && <p className="text-sm text-ok">{msg.message ?? "Listo"} ✓</p>}
    </div>
  );
}
