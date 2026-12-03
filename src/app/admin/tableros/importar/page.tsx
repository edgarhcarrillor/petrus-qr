import Link from "next/link";
import { Suspense } from "react";
import { requireAccount } from "@/lib/account";
import { ImportForm } from "./import-form";

export const metadata = { title: "Importar tableros" };

export default function ImportarPage() {
  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/admin" className="text-sm text-muted hover:underline">
        ← Mis QR
      </Link>
      <h1 className="mb-1 mt-2 text-2xl font-semibold">Importar tableros desde CSV</h1>
      <p className="mb-6 text-sm text-muted">
        Carga muchos tableros de una vez: cada fila crea un QR con su nombre, serial y ubicación. Luego puedes asignarles
        trabajos de mantenimiento a todos o a los que elijas.
      </p>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Form />
      </Suspense>
    </div>
  );
}

async function Form() {
  const { supabase, account } = await requireAccount();
  if (account.is_superadmin) return <p className="text-muted">La cuenta de administración no tiene tableros.</p>;
  if (!account.editable) {
    return <p className="card p-5 text-sm text-muted">Tu cuenta está en solo lectura por un pago pendiente.</p>;
  }
  const { data } = await supabase.from("qr_codes").select("board_serial");
  const serials = (data ?? []).flatMap((q) => (q.board_serial ? [q.board_serial.toUpperCase()] : []));
  const free = account.max_qr >= 10000 ? null : Math.max(0, account.max_qr - (data?.length ?? 0));
  return <ImportForm existingSerials={serials} free={free} />;
}
