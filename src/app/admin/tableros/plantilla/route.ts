import { templateCsv } from "@/lib/boards-csv";

/** GET /admin/tableros/plantilla — CSV modelo para la carga masiva de tableros. */
export function GET() {
  return new Response(templateCsv(), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="plantilla-tableros-petrus-qr.csv"',
      "Cache-Control": "no-store",
    },
  });
}
