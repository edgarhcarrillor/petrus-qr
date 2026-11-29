"use client";

import { useActionState } from "react";
import { PasswordInput } from "@/components/password-input";
import { changePassword } from "../actions";

export function PasswordForm() {
  const [result, action, pending] = useActionState(changePassword, null);
  return (
    <form action={action} className="card flex flex-col gap-4 p-6">
      <label className="field">
        <span>Contraseña nueva</span>
        <PasswordInput name="password" autoComplete="new-password" minLength={10} required />
      </label>
      <label className="field">
        <span>Repítela</span>
        <PasswordInput name="repeat" autoComplete="new-password" minLength={10} required />
      </label>
      <p className="text-xs text-muted">Mínimo 10 caracteres.</p>
      {result && !result.ok && <p className="text-sm text-danger">{result.error}</p>}
      <button className="btn btn-primary" disabled={pending}>
        {pending ? "Guardando…" : "Guardar"}
      </button>
    </form>
  );
}
