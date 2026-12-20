import { isJobLevel, type JobLevel } from "@/lib/jobs";

export type JobFilters = {
  qr: string | null;
  /** «op:<id>» o «area:<id>» (operación, sitio o sector). */
  ubic: string | null;
  tablero: string | null;
  nivel: JobLevel | null;
  q: string | null;
  estado: "pendientes" | "cerrados" | "realizado" | "parcial" | "no_realizado" | "cancelado" | "todos";
};

const UUID_RE = /^[0-9a-f-]{36}$/i;
const ESTADOS = ["pendientes", "cerrados", "realizado", "parcial", "no_realizado", "cancelado", "todos"] as const;

/** Filtros del panel de trabajos leídos de la URL (?ubic=&qr=&tablero=&nivel=&q=&estado=). */
export function jobFilters(sp: Record<string, string | string[] | undefined> | URLSearchParams): JobFilters {
  const get = (k: string) => {
    const v = sp instanceof URLSearchParams ? sp.get(k) : sp[k];
    return typeof v === "string" && v.trim() ? v.trim() : null;
  };
  const qr = get("qr");
  const tablero = get("tablero");
  const nivel = get("nivel");
  const estado = get("estado");
  return {
    qr: qr && UUID_RE.test(qr) ? qr : null,
    ubic: /^(op|area):[0-9a-f-]{36}$/i.test(get("ubic") ?? "") ? get("ubic") : null,
    tablero: tablero && UUID_RE.test(tablero) ? tablero : null,
    nivel: isJobLevel(nivel) ? nivel : null,
    q: get("q")?.slice(0, 60) ?? null,
    estado: ESTADOS.includes(estado as JobFilters["estado"]) ? (estado as JobFilters["estado"]) : "pendientes",
  };
}
