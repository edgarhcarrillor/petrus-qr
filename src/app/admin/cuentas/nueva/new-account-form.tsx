"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { qrBaseUrl } from "@/lib/constants";
import { createAccount } from "../actions";
import { Credentials } from "../credentials";
import { PackageFields } from "../package-fields";

export function NewAccountForm({ today }: { today: string }) {
  const [result, action, pending] = useActionState(createAccount, null);
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- origin solo existe en el navegador
    setOrigin(qrBaseUrl(window.location.origin));
  }, []);

  if (result?.ok) {
    return (
      <div className="card flex flex-col gap-4 p-6">
        <p className="font-medium">Cuenta creada ✓</p>
        <Credentials email={result.email} password={result.password} loginUrl={`${origin}/login`} />
        <div className="flex gap-2">
          <Link href={`/admin/cuentas/${result.ownerId}`} className="btn">
            Ver la cuenta
          </Link>
          <Link href="/admin/cuentas" className="btn">
            Volver a cuentas
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form action={action} className="card flex flex-col gap-4 p-6">
      <label className="field">
        <span>Empresa</span>
        <input name="company" required maxLength={120} placeholder="Minera Ejemplo SpA" />
      </label>
      <label className="field">
        <span>Correo del cliente (será su usuario)</span>
        <input name="email" type="email" required maxLength={200} autoComplete="off" />
      </label>

      <PackageFields />

      <div className="grid gap-4 sm:grid-cols-3">
        <label className="field">
          <span>Inicio</span>
          <input name="start" type="date" defaultValue={today} required />
        </label>
        <label className="field">
          <span>Meses pagados</span>
          <input name="months" type="number" min={1} max={120} defaultValue={12} required />
        </label>
        <label className="field">
          <span>
            Monto <span className="font-normal text-muted">(CLP)</span>
          </span>
          <input name="amount" inputMode="numeric" placeholder="opcional" />
        </label>
      </div>
      <label className="field">
        <span>
          Notas internas <span className="font-normal text-muted">(opcional)</span>
        </span>
        <textarea name="notes" rows={2} maxLength={2000} placeholder="Contacto, factura, condiciones…" />
      </label>

      {result && !result.ok && <p className="text-sm text-danger">{result.error}</p>}
      <button className="btn btn-primary" disabled={pending}>
        {pending ? "Creando…" : "Crear cuenta"}
      </button>
    </form>
  );
}
