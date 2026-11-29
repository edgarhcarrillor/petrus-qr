"use client";

import { useActionState } from "react";
import { PasswordInput } from "@/components/password-input";
import { signIn } from "./actions";

export function LoginForm() {
  const [error, action, pending] = useActionState(signIn, null);
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="field">
        <span>Correo</span>
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label className="field">
        <span>Contraseña</span>
        <PasswordInput name="password" autoComplete="current-password" required />
      </label>
      {error && <p className="text-sm text-danger">{error}</p>}
      <button className="btn btn-primary" disabled={pending}>
        {pending ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
