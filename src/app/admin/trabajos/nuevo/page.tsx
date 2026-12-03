import Link from "next/link";
import { Suspense } from "react";
import { requireAccount } from "@/lib/account";
import { NewJobForm, type BoardOption } from "./new-job-form";

export const metadata = { title: "Nuevo trabajo" };

export default function NuevoTrabajoPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/admin/trabajos" className="text-sm text-muted hover:underline">
        ← Trabajos
      </Link>
      <h1 className="mb-1 mt-2 text-2xl font-semibold">Nuevo trabajo de mantenimiento</h1>
      <p className="mb-6 text-sm text-muted">
        Se crea un trabajo por cada tablero elegido. El técnico lo verá al escanear el QR del tablero y lo cerrará con
        fotos de antes y después.
      </p>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Form />
      </Suspense>
    </div>
  );
}

async function Form() {
  const { supabase, account } = await requireAccount();
  if (!account.feat_jobs) {
    return (
      <p className="card p-5 text-sm text-muted">
        Tu paquete no incluye trabajos de mantenimiento.{" "}
        <Link href="/admin/cuenta" className="text-brand underline">
          Agrégalo desde Mi cuenta
        </Link>
        .
      </p>
    );
  }
  const { data } = await supabase
    .from("qr_codes")
    .select("id, title, board_serial, board_location, client_label")
    .order("board_serial", { ascending: true, nullsFirst: false })
    .order("title");
  const boards: BoardOption[] = (data ?? []).map((q) => ({
    id: q.id,
    title: q.title,
    serial: q.board_serial,
    location: q.board_location,
    client: q.client_label,
  }));
  return <NewJobForm boards={boards} />;
}
