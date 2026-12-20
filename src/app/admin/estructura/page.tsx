import { Suspense } from "react";
import { requireAccount } from "@/lib/account";
import { loadStructure } from "@/lib/structure";
import { StructureEditor } from "./structure-editor";

export const metadata = { title: "Estructura" };

export default function EstructuraPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold">Estructura</h1>
      <p className="mb-6 text-sm text-muted">
        Cómo está organizado tu cliente: la <strong>operación</strong> (ej: Minera Punta del Cobre) tiene{" "}
        <strong>sitios</strong> (Mina A, Mina B, Planta A…) y cada sitio puede tener <strong>sectores</strong>{" "}
        (Superficie, Subterránea). Cada QR —un tipo de tablero: comunicaciones, control…— va en un sitio o sector, y sus
        avisos y trabajos se ven por operación, sitio o sector.
      </p>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Content />
      </Suspense>
    </div>
  );
}

async function Content() {
  const { supabase, account } = await requireAccount();
  if (account.is_superadmin) {
    return <div className="card p-6 text-muted">La cuenta de administración no tiene estructura.</div>;
  }
  const [structure, qrRes] = await Promise.all([
    loadStructure(supabase),
    supabase.from("qr_codes").select("area_id"),
  ]);
  const qrCount: Record<string, number> = {};
  let unplaced = 0;
  for (const q of qrRes.data ?? []) {
    if (q.area_id) qrCount[q.area_id] = (qrCount[q.area_id] ?? 0) + 1;
    else unplaced++;
  }
  return (
    <>
      {unplaced > 0 && structure.some((o) => o.sites.length) && (
        <p className="mb-4 rounded-lg bg-warn-bg p-3 text-sm text-warn-fg">
          {unplaced} QR sin ubicación. Asígnasela en «Datos del QR», dentro de cada QR.
        </p>
      )}
      <StructureEditor structure={structure} qrCount={qrCount} readOnly={!account.editable} />
    </>
  );
}
