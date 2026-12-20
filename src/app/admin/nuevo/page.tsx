import Link from "next/link";
import { Suspense } from "react";
import { requireAccount } from "@/lib/account";
import { CONTACT_EMAIL, packageLabel } from "@/lib/billing";
import { SubmitButton } from "@/components/submit-button";
import { createQr } from "../actions";
import { boardsUnlimited } from "@/lib/boards";
import { BoardsFileField } from "./boards-file-field";
import { PlaceSelect } from "@/components/place-select";
import { loadStructure, placeOptions } from "@/lib/structure";

export const metadata = { title: "Nuevo QR" };

export default function NuevoQr(props: PageProps<"/admin/nuevo">) {
  return (
    <div className="mx-auto max-w-xl">
      <Link href="/admin" className="text-sm text-muted hover:underline">
        ← Mis QR
      </Link>
      <h1 className="mb-6 mt-2 text-2xl font-semibold">Nuevo QR</h1>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <NewQrForm searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function NewQrForm({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase, account } = await requireAccount();
  if (account.is_superadmin) {
    return (
      <div className="card p-6 text-muted">
        La cuenta de administración de la plataforma no crea QR. Usa una cuenta de cliente.
      </div>
    );
  }
  const [{ count }, structure] = await Promise.all([
    supabase.from("qr_codes").select("id", { count: "exact", head: true }),
    loadStructure(supabase),
  ]);
  const used = count ?? 0;
  const hasPlaces = structure.some((o) => o.sites.length);
  const preset = typeof sp.area === "string" && placeOptions(structure).some((g) => g.places.some((x) => x.id === sp.area)) ? sp.area : null;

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
          <input name="title" required maxLength={120} placeholder="Tablero de comunicaciones" />
        </label>
        <label className="field">
          <span>Ubicación (operación › sitio › sector)</span>
          <PlaceSelect structure={structure} value={preset} />
          <span className="text-xs font-normal text-muted">
            {hasPlaces ? "¿Falta un sitio o sector? " : "Aún no tienes estructura. "}
            <Link href="/admin/estructura" className="text-brand underline">
              {hasPlaces ? "Agrégalo en Estructura" : "Crea tus operaciones, minas y plantas"}
            </Link>
            .
          </span>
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
