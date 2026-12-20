/**
 * Lector mínimo de Excel (.xlsx) para el navegador, sin dependencias: abre el
 * ZIP, descomprime con DecompressionStream y lee la primera hoja con DOMParser.
 * Devuelve la hoja como filas de texto (igual que el lector de CSV).
 *
 * No lee el formato antiguo .xls (binario): para eso, «Guardar como» .xlsx o CSV.
 */

type ZipEntry = { method: number; size: number; offset: number };

function zipEntries(buf: ArrayBuffer): Map<string, ZipEntry> {
  const dv = new DataView(buf);
  // Fin del directorio central: firma 0x06054b50, buscada desde el final.
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65_557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("El archivo no es un Excel .xlsx válido");
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const out = new Map<string, ZipEntry>();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const size = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(buf, p + 46, nameLen));
    // Los datos empiezan después de la cabecera local (su nombre y extra pueden diferir).
    const offset = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    out.set(name.replace(/^\/+/, ""), { method, size, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

async function readEntry(buf: ArrayBuffer, e: ZipEntry): Promise<string> {
  const raw = new Uint8Array(buf, e.offset, e.size);
  if (e.method === 0) return new TextDecoder().decode(raw);
  if (e.method !== 8) throw new Error("Compresión no soportada en el Excel");
  const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(stream).text();
}

const xml = (s: string) => new DOMParser().parseFromString(s, "application/xml");
const all = (n: Document | Element, tag: string) => Array.from(n.getElementsByTagNameNS("*", tag));

/** «B12» → 1 (columna, desde 0). */
function colIndex(ref: string | null, fallback: number) {
  const m = ref?.match(/^([A-Z]+)/i);
  if (!m) return fallback;
  return m[1].toUpperCase().split("").reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
}

/** Texto de un <si> o <is>: todas sus <t>, sin las fonéticas (<rPh>). */
function richText(el: Element) {
  return all(el, "t")
    .filter((t) => t.parentElement?.localName !== "rPh")
    .map((t) => t.textContent ?? "")
    .join("");
}

export function isXlsx(file: File) {
  return /\.xlsx$/i.test(file.name) || file.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
}

/** Primera hoja del Excel como filas de texto. */
export async function readXlsx(file: File): Promise<string[][]> {
  const buf = await file.arrayBuffer();
  const entries = zipEntries(buf);
  const get = async (path: string) => {
    const e = entries.get(path);
    return e ? readEntry(buf, e) : null;
  };

  // Primera hoja según el libro (no siempre es sheet1.xml).
  let sheetPath = "xl/worksheets/sheet1.xml";
  const [wb, rels] = await Promise.all([get("xl/workbook.xml"), get("xl/_rels/workbook.xml.rels")]);
  if (wb && rels) {
    const first = all(xml(wb), "sheet")[0];
    const rid = first?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") ?? first?.getAttribute("r:id");
    const target = all(xml(rels), "Relationship").find((r) => r.getAttribute("Id") === rid)?.getAttribute("Target");
    if (target) sheetPath = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
  }
  const sheet = await get(sheetPath);
  if (!sheet) throw new Error("No se encontró la hoja en el Excel");

  const ssXml = await get("xl/sharedStrings.xml");
  const shared = ssXml ? all(xml(ssXml), "si").map(richText) : [];

  const rows: string[][] = [];
  for (const row of all(xml(sheet), "row")) {
    const cells: string[] = [];
    all(row, "c").forEach((c, i) => {
      const t = c.getAttribute("t");
      const v = all(c, "v")[0]?.textContent ?? "";
      const text =
        t === "s" ? (shared[Number(v)] ?? "") : t === "inlineStr" ? richText(c) : t === "b" ? (v === "1" ? "VERDADERO" : "FALSO") : v;
      cells[colIndex(c.getAttribute("r"), i)] = text;
    });
    rows.push(Array.from(cells, (c) => c ?? ""));
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}
