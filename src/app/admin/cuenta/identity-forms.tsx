"use client";

import { useActionState, useState } from "react";
import { PasswordInput } from "@/components/password-input";
import { submitKeepingValues } from "@/lib/forms";
import { requestEmailChange, updateMyName } from "../actions";

/** Nombre de quien usa la cuenta (saludo «Hola, …»). */
export function NameForm({ current }: { current: string | null }) {
  const [result, action, pending] = useActionState(updateMyName, null);
  return (
    <form onSubmit={submitKeepingValues(action)} className="flex flex-wrap items-end gap-2">
      <label className="field min-w-0 flex-1">
        <span>Tu nombre</span>
        <input name="contact_name" defaultValue={current ?? ""} required maxLength={120} autoComplete="name" placeholder="Nombre y apellido" />
      </label>
      <button className="btn" disabled={pending}>
        {pending ? "Guardando…" : "Guardar"}
      </button>
      {result && !result.ok && <p className="w-full text-sm text-danger">{result.error}</p>}
      {result?.ok && <p className="w-full text-sm text-ok">Guardado ✓</p>}
    </form>
  );
}

/** Pedir el cambio del correo de acceso: llega un enlace al correo nuevo. */
export function EmailChangeForm() {
  const [open, setOpen] = useState(false);
  const [result, action, pending] = useActionState(requestEmailChange, null);

  if (result?.ok) {
    return (
      <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-ok">
        Te enviamos un enlace a <strong>{result.sentTo}</strong>. Ábrelo para confirmar el cambio (vence en 24 horas).
        Hasta entonces sigues entrando con tu correo actual.
      </p>
    );
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-sm text-brand underline">
        Cambiar correo de acceso
      </button>
    );
  }
  return (
    <form onSubmit={submitKeepingValues(action)} className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <p className="text-sm text-muted">
        Útil si la cuenta pasa a otra persona. La cuenta, su código, tus QR y avisos no cambian; solo el correo con
        que se entra.
      </p>
      <label className="field">
        <span>Correo nuevo</span>
        <input name="new_email" type="email" required maxLength={200} autoComplete="email" />
      </label>
      <label className="field">
        <span>Tu contraseña actual</span>
        <PasswordInput name="password" required autoComplete="current-password" />
      </label>
      {result && !result.ok && <p className="text-sm text-danger">{result.error}</p>}
      <div className="flex gap-2">
        <button className="btn btn-primary" disabled={pending}>
          {pending ? "Enviando…" : "Enviar enlace de confirmación"}
        </button>
        <button type="button" className="btn" onClick={() => setOpen(false)}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
