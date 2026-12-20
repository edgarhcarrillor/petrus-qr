import Link from "next/link";
import { Suspense } from "react";
import { requireAccount } from "@/lib/account";
import { CONTACT_EMAIL, packageLabel } from "@/lib/billing";
import { SubmitButton } from "@/components/submit-button";
import { createQr } from "../actions";
import { boardsUnlimited } from "@/lib/boards";
import { BoardsFileField } from "./boards-file-field";

export const metadata = { title: "Nuevo QR" };

export default function NuevoQr() {
  return (
    <div className="mx-auto max-w-xl">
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
  if (account.is_superadmin) {
    return (
      <div className="card p-6 text-muted">
        La cuenta de administración de la plataforma no crea QR. Usa una cuenta de cliente.
      </div>
    );
  }
  const [{ count }, labels] = await Promise.all([
    supabase.from("qr_codes").select("id", { count: "exact", head: true }),
    supabase.from("qr_codes").select("client_label").not("client_label", "is", null),
  ]);
  const used = count ?? 0;
  const clients = [...new Set((labels.data ?? []).map((r) => r.client_label as string))].sort();

  if (!account.editable) {
    return (
      <div className="card p-6 text-muted">
        Tu cuenta está en solo lectura por un pago pendiente. Escribe a{" "}
        <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-brand underline">{CONTACT_EMAIL}</a> para
        regularizar.
      </div>
    );
  }
  if (used >= account.max_qr) {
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
        {/* Id del QR fijado al abrir el formulario: un doble envío no crea dos. */}
        <input type="hidden" name="id" value={crypto.randomUUID()} />
        <label className="field">
          <span>Nombre</span>
          <input name="title" required maxLength={120} placeholder="Gabinete comunicaciones — Piso 3" />
        </label>
        <label className="field">
          <span>
            Cliente / instalación <span className="font-normal text-muted">(opcional)</span>
          </span>
          <input name="client_label" maxLength={80} placeholder="Ej: Minera Norte — Planta 2" list="client-labels" />
          <datalist id="client-labels">
            {clients.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span>
            Descripción <span className="font-normal text-muted">(opcional, solo la ves tú)</span>
          </span>
          <textarea name="description" rows={3} maxLength={1000} placeholder="Ubicación, cliente, notas…" />
        </label>
        <BoardsFileField limit={boardsUnlimited(account.boards_per_qr) ? null : account.boards_per_qr} />
        <p className="text-sm text-muted">
          Al crearlo se genera un código fijo. Después le subes el contenido (planos, foto, link o
          texto) y lo puedes cambiar cuando quieras sin reimprimir el QR.
        </p>
        {account.max_qr < 10000 && (
          <p className="text-sm text-muted">
            Usas {used} de {account.max_qr} planos de tu paquete.
          </p>
        )}
        <SubmitButton pendingText="Creando…">Crear QR</SubmitButton>
      </form>
  );
}
