import Link from "next/link";
import { Suspense } from "react";
import { requireAccount } from "@/lib/account";
import { NewJobForm, type BoardGroup } from "./new-job-form";

export const metadata = { title: "Nuevo trabajo" };

export default function NuevoTrabajoPage(props: PageProps<"/admin/trabajos/nuevo">) {
  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/admin/trabajos" className="text-sm text-muted hover:underline">
        ← Trabajos
      </Link>
      <h1 className="mb-1 mt-2 text-2xl font-semibold">Nuevo trabajo de mantenimiento</h1>
      <p className="mb-6 text-sm text-muted">
        Elige los tableros (de uno o varios tipos), el nivel y publica. Se crea un trabajo por cada tablero; el técnico lo
        ve al escanear el QR de ese tipo de tablero y lo cierra con fotos de antes y después.
      </p>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Form searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Form({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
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
  const [qrRes, boardRes] = await Promise.all([
    supabase.from("qr_codes").select("id, title, client_label").order("title"),
    supabase.from("boards").select("id, qr_id, serial, name, location").order("serial"),
  ]);
  const groups: BoardGroup[] = (qrRes.data ?? [])
    .map((q) => ({
      qrId: q.id,
      title: q.title,
      client: q.client_label,
      boards: (boardRes.data ?? [])
        .filter((b) => b.qr_id === q.id)
        .map((b) => ({ id: b.id, serial: b.serial, name: b.name, location: b.location })),
    }))
    .filter((g) => g.boards.length);
  const preselect = typeof sp.qr === "string" ? sp.qr : null;
  return <NewJobForm groups={groups} preselectQr={preselect} />;
}
