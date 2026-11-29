import Link from "next/link";
import { Suspense } from "react";
import { requireAccount } from "@/lib/account";
import { CONTACT_EMAIL, packageLabel } from "@/lib/billing";
import { createQr } from "../actions";

export const metadata = { title: "Nuevo QR" };

export default function NuevoQr() {
  return (
    <div className="mx-auto max-w-lg">
      <Link href="/admin" className="text-sm text-muted hover:underline">
        ← Mis QR
      </Link>
      <h1 className="mb-6 mt-2 text-2xl font-semibold">Nuevo QR</h1>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <NewQrForm />
      </Suspense>
    </div>
  );
}

async function NewQrForm() {
  const { supabase, account } = await requireAccount();
  const { count } = await supabase.from("qr_codes").select("id", { count: "exact", head: true });
  const used = count ?? 0;

  if (!account.editable) {
    return (
      <div className="card p-6 text-muted">
        Tu cuenta está en solo lectura por un pago pendiente. Escribe a{" "}
        <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-brand underline">{CONTACT_EMAIL}</a> para
        regularizar.
      </div>
    );
  }
  if (!account.is_superadmin && used >= account.max_qr) {
    return (
      <div className="card p-6 text-muted">
        Ya usas {used} de {account.max_qr} planos de tu paquete ({packageLabel(account.max_qr)}). Para agregar más,
        escribe a{" "}
        <a href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Ampliar paquete Petrus QR")}`} className="font-medium text-brand underline">
          {CONTACT_EMAIL}
        </a>
        .
      </div>
    );
  }

  return (
      <form action={createQr} className="card flex flex-col gap-4 p-6">
        <label className="field">
          <span>Nombre</span>
          <input name="title" required maxLength={120} placeholder="Gabinete comunicaciones — Piso 3" />
        </label>
        <label className="field">
          <span>
            Descripción <span className="font-normal text-muted">(opcional, solo la ves tú)</span>
          </span>
          <textarea name="description" rows={3} maxLength={1000} placeholder="Ubicación, cliente, notas…" />
        </label>
        <p className="text-sm text-muted">
          Al crearlo se genera un código fijo. Después le subes el contenido (planos, foto, link o
          texto) y lo puedes cambiar cuando quieras sin reimprimir el QR.
        </p>
        {!account.is_superadmin && (
          <p className="text-sm text-muted">
            Usas {used} de {account.max_qr} planos de tu paquete.
          </p>
        )}
        <button className="btn btn-primary">Crear QR</button>
      </form>
  );
}
