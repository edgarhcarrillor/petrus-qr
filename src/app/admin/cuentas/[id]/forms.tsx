"use client";

import { useActionState, useEffect, useState } from "react";
import { submitKeepingValues } from "@/lib/forms";
import { KeyRound } from "lucide-react";
import type { Account } from "@/lib/account";
import { qrBaseUrl } from "@/lib/constants";
import { activateAccount, changeLoginEmail, registerPayment, resetPassword, updateAccount } from "../actions";
import { Credentials } from "../credentials";
import { PackageFields } from "../package-fields";

export function PaymentForm({ ownerId, today, months = 12 }: { ownerId: string; today: string; months?: number }) {
  const [result, action, pending] = useActionState(registerPayment.bind(null, ownerId), null);
  return (
    <form onSubmit={submitKeepingValues(action)} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="field">
          <span>Meses</span>
          <input name="months" type="number" min={1} max={120} defaultValue={months} required />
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
    <form onSubmit={submitKeepingValues(action)} className="flex flex-col gap-4">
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
        boardsPerQr={a.boards_per_qr}
        featSearch={a.feat_search}
        featLogo={a.feat_logo}
        featFeedback={a.feat_feedback}
        featJobs={a.feat_jobs}
        adjustService={a.adjust_service}
        termMonths={a.term_months}
      />
      {a.status === "activa" && (
        <label className="field sm:max-w-56">
          <span>Pagado hasta (corrección manual)</span>
          <input name="paid_until" type="date" defaultValue={a.paid_until ?? ""} />
          <span className="text-xs font-normal text-muted">Vacío = sin vencimiento.</span>
        </label>
      )}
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

  if (result?.ok && result.password) {
    return <Credentials email={result.email} password={result.password} loginUrl={`${base}/login`} />;
  }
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

/** Pago confirmado de una cuenta pendiente: activa, genera la clave y la envía. */
export function ActivateForm({ ownerId, today, amount }: { ownerId: string; today: string; amount: number | null }) {
  const [result, action, pending] = useActionState(activateAccount.bind(null, ownerId), null);
  const [base, setBase] = useState("");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- origin solo existe en el navegador
    setBase(qrBaseUrl(window.location.origin));
  }, []);

  if (result?.ok && result.password) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium text-ok">Cuenta activada ✓</p>
        {result.emailed ? (
          <p className="text-sm text-muted">Le enviamos el acceso por correo a {result.email}.</p>
        ) : (
          <p className="text-sm text-muted">No se pudo enviar el correo: entrégale estos datos tú.</p>
        )}
        <Credentials email={result.email} password={result.password} loginUrl={`${base}/login`} />
      </div>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        if (!confirm("¿Confirmas que el pago llegó? La cuenta se activa y el cliente recibe su acceso.")) {
          e.preventDefault();
          return;
        }
        submitKeepingValues(action)(e);
      }}
      className="flex flex-col gap-3"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="field">
          <span>Inicio del periodo</span>
          <input name="start" type="date" defaultValue={today} required />
        </label>
        <label className="field">
          <span>Monto pagado (CLP)</span>
          <input name="amount" inputMode="numeric" defaultValue={amount ?? ""} placeholder="opcional" />
        </label>
      </div>
      <label className="field">
        <span>Nota</span>
        <input name="note" maxLength={500} placeholder="Transferencia, N° factura…" />
      </label>
      {result && !result.ok && <p className="text-sm text-danger">{result.error}</p>}
      <button className="btn btn-primary self-start" disabled={pending}>
        {pending ? "Activando…" : "Pago confirmado: activar"}
      </button>
    </form>
  );
}

/** Cambiar el correo de acceso (la cuenta y su código siguen iguales). */
export function ChangeEmailForm({ ownerId, current }: { ownerId: string; current: string | null }) {
  const [result, action, pending] = useActionState(changeLoginEmail.bind(null, ownerId), null);
  return (
    <form onSubmit={submitKeepingValues(action)} className="flex flex-col gap-2">
      <label className="field">
        <span>Nuevo correo de acceso</span>
        <input name="new_email" type="email" required maxLength={200} placeholder={current ?? "correo@empresa.cl"} />
      </label>
      <p className="text-xs text-muted">
        La cuenta, su código, sus QR y avisos no cambian. Si la cuenta pasa a otra persona, genera además una clave
        temporal nueva.
      </p>
      {result && !result.ok && <p className="text-sm text-danger">{result.error}</p>}
      {result?.ok && <p className="text-sm text-ok">{result.message} ✓</p>}
      <button className="btn self-start" disabled={pending}>
        {pending ? "Cambiando…" : "Cambiar correo"}
      </button>
    </form>
  );
}
