import Link from "next/link";
import { OPEN_REPORT_STATUSES } from "@/lib/reports";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireAccount } from "@/lib/account";
import { boardsUnlimited, type Board } from "@/lib/boards";
import { BoardsManager } from "./boards-manager";

export const metadata = { title: "Tableros" };

export default function TablerosPage(props: PageProps<"/admin/qr/[id]/tableros">) {
  return (
    <div className="mx-auto max-w-5xl">
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Content params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Content({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  // Error al importar los tableros junto con la creación del QR.
  const importError = typeof sp.error === "string" ? sp.error.slice(0, 300) : null;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, account } = await requireAccount();
  const [qrRes, boardsRes, jobsRes, reportsRes] = await Promise.all([
    supabase.from("qr_codes").select("id, title, client_label").eq("id", id).maybeSingle(),
    supabase.from("boards").select("*").eq("qr_id", id).order("serial"),
    account.feat_jobs
      ? supabase.from("work_orders").select("board_id").eq("qr_id", id).eq("status", "pendiente")
      : Promise.resolve({ data: [] as { board_id: string | null }[] }),
    supabase.from("field_reports").select("board_id").eq("qr_id", id).in("status", OPEN_REPORT_STATUSES),
  ]);
  const qr = qrRes.data;
  if (!qr) notFound();
  const boards = (boardsRes.data ?? []) as Board[];
  const pending: Record<string, number> = {};
  for (const j of jobsRes.data ?? []) if (j.board_id) pending[j.board_id] = (pending[j.board_id] ?? 0) + 1;
  const reports: Record<string, number> = {};
  for (const r of reportsRes.data ?? []) if (r.board_id) reports[r.board_id] = (reports[r.board_id] ?? 0) + 1;
  const limit = boardsUnlimited(account.boards_per_qr) ? null : account.boards_per_qr;

  return (
    <>
      <Link href={`/admin/qr/${qr.id}`} className="text-sm text-muted hover:underline">
        ← {qr.title}
      </Link>
      <div className="mb-6 mt-2">
        <h1 className="text-2xl font-semibold">Tableros de «{qr.title}»</h1>
        <p className="text-sm text-muted">
          Todos estos tableros comparten el mismo plano y el mismo QR impreso. Cada uno se identifica por su serial: con él
          se le asignan trabajos y se ligan los avisos de terreno.
        </p>
      </div>
      {importError && (
        <p className="mb-5 rounded-lg bg-warn-bg p-3 text-sm text-warn-fg">
          El QR se creó, pero los tableros del archivo no se cargaron: {importError} Vuelve a importarlos aquí.
        </p>
      )}
      <BoardsManager
        qrId={qr.id}
        boards={boards}
        limit={limit}
        pending={pending}
        reports={reports}
        featJobs={account.feat_jobs}
        readOnly={!account.editable || account.is_superadmin}
      />
    </>
  );
}
