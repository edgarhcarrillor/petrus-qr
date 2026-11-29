"use client";

import { useActionState, useEffect, useState } from "react";
import { KeyRound } from "lucide-react";
import type { Account } from "@/lib/account";
import { qrBaseUrl } from "@/lib/constants";
import { registerPayment, resetPassword, updateAccount } from "../actions";
import { Credentials } from "../credentials";
import { PackageFields } from "../package-fields";

export function PaymentForm({ ownerId, today }: { ownerId: string; today: string }) {
  const [result, action, pending] = useActionState(registerPayment.bind(null, ownerId), null);
  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="field">
          <span>Meses</span>
          <input name="months" type="number" min={1} max={120} defaultValue={12} required />
        </label>
        <label className="field">
          <span>Monto (CLP)</span>
          <input name="amount" inputMode="numeric" placeholder="opcional" />
        </label>
        <label className="field">
          <span>Fecha de pago</span>
          <input name="paid_on" type="date" defaultValue={today} required />
        </label>
      </div>
      <label className="field">
        <span>Nota</span>
        <input name="note" maxLength={500} placeholder="Transferencia, N° factura…" />
      </label>
      {result && !result.ok && <p className="text-sm text-danger">{result.error}</p>}
      {result?.ok && <p className="text-sm text-ok">{result.message} ✓</p>}
      <button className="btn btn-primary self-start" disabled={pending}>
        {pending ? "Registrando…" : "Registrar pago"}
      </button>
    </form>
  );
}

export function EditAccountForm({ account: a }: { account: Account }) {
  const [result, action, pending] = useActionState(updateAccount.bind(null, a.owner_id), null);
  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field">
          <span>Empresa</span>
          <input name="company" defaultValue={a.company} required maxLength={120} />
        </label>
        <label className="field">
          <span>Correo de contacto</span>
          <input name="contact_email" type="email" defaultValue={a.contact_email ?? ""} maxLength={200} />
        </label>
      </div>
      <PackageFields
        maxQr={a.max_qr}
        featSearch={a.feat_search}
        featLogo={a.feat_logo}
        adjustService={a.adjust_service}
      />
      <label className="field sm:max-w-56">
        <span>Pagado hasta (corrección manual)</span>
        <input name="paid_until" type="date" defaultValue={a.paid_until ?? ""} required />
      </label>
      <label className="field">
        <span>Notas internas</span>
        <textarea name="notes" rows={2} maxLength={2000} defaultValue={a.notes ?? ""} />
      </label>
      <p className="text-xs text-muted">
        El correo de contacto es informativo: el usuario para entrar sigue siendo el correo con que se creó la cuenta.
      </p>
      {result && !result.ok && <p className="text-sm text-danger">{result.error}</p>}
      {result?.ok && <p className="text-sm text-ok">{result.message} ✓</p>}
      <button className="btn self-start" disabled={pending}>
        {pending ? "Guardando…" : "Guardar cambios"}
      </button>
    </form>
  );
}

export function ResetPasswordButton({ ownerId }: { ownerId: string }) {
  const [result, action, pending] = useActionState(resetPassword.bind(null, ownerId), null);
  const [base, setBase] = useState("");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- origin solo existe en el navegador
    setBase(qrBaseUrl(window.location.origin));
  }, []);

  if (result?.ok) return <Credentials email={result.email} password={result.password} loginUrl={`${base}/login`} />;
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm("¿Generar una clave temporal nueva? La actual deja de funcionar.")) e.preventDefault();
      }}
    >
      {result && !result.ok && <p className="mb-2 text-sm text-danger">{result.error}</p>}
      <button className="btn" disabled={pending}>
        <KeyRound size={15} /> {pending ? "Generando…" : "Generar clave temporal nueva"}
      </button>
    </form>
  );
}
