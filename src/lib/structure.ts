/**
 * Estructura del cliente: operación › sitio › sector (opcional) › QR.
 * Ej: Minera Punta del Cobre › Mina A › Subterránea › «Tablero de comunicaciones».
 */

import type { SupabaseClient } from "@supabase/supabase-js";

export const AREA_KINDS = [
  { key: "mina", label: "Mina" },
  { key: "planta", label: "Planta" },
  { key: "subterranea", label: "Subterránea" },
  { key: "superficie", label: "Superficie" },
  { key: "otra", label: "Otra" },
] as const;
export type AreaKind = (typeof AREA_KINDS)[number]["key"];

/** Tipos que se ofrecen primero para un sitio y para un sector. */
export const SITE_KINDS: AreaKind[] = ["mina", "planta", "otra"];
export const SECTOR_KINDS: AreaKind[] = ["subterranea", "superficie", "otra"];

export const AREA_KIND_LABEL = Object.fromEntries(AREA_KINDS.map((k) => [k.key, k.label])) as Record<AreaKind, string>;
export const isAreaKind = (v: unknown): v is AreaKind => AREA_KINDS.some((k) => k.key === v);

export type Area = { id: string; operation_id: string; parent_id: string | null; name: string; kind: AreaKind };
/** Sitio con sus sectores. */
export type Site = Area & { sectors: Area[] };
export type Operation = { id: string; name: string; sites: Site[] };

/** Operaciones del usuario (RLS) con sus sitios y sectores, ordenados por nombre. */
export async function loadStructure(supabase: SupabaseClient): Promise<Operation[]> {
  const [ops, areasRes] = await Promise.all([
    supabase.from("operations").select("id, name").order("name"),
    supabase.from("areas").select("id, operation_id, parent_id, name, kind").order("name"),
  ]);
  const areas = (areasRes.data ?? []) as Area[];
  return (ops.data ?? []).map((o) => ({
    id: o.id as string,
    name: o.name as string,
    sites: areas
      .filter((a) => a.operation_id === o.id && !a.parent_id)
      .map((s) => ({ ...s, sectors: areas.filter((a) => a.parent_id === s.id) })),
  }));
}

/** Todas las ubicaciones donde puede ir un QR, con su ruta: «Mina A», «Mina A › Subterránea». */
export function placeOptions(structure: Operation[]) {
  return structure.map((o) => ({
    operation: o.name,
    places: o.sites.flatMap((s) => [
      { id: s.id, label: s.name },
      ...s.sectors.map((x) => ({ id: x.id, label: `${s.name} › ${x.name}` })),
    ]),
  }));
}

/**
 * Filtro de ubicación en la URL: «op:<id>» (toda la operación) o «area:<id>»
 * (un sitio con sus sectores, o un sector). Devuelve los ids de área que abarca.
 */
export function areaScope(structure: Operation[], value: unknown): { value: string; areaIds: string[]; label: string } | null {
  if (typeof value !== "string") return null;
  const [kind, id] = value.split(":");
  for (const o of structure) {
    if (kind === "op" && o.id === id) {
      return { value, areaIds: o.sites.flatMap((s) => [s.id, ...s.sectors.map((x) => x.id)]), label: o.name };
    }
    if (kind !== "area") continue;
    for (const s of o.sites) {
      if (s.id === id) return { value, areaIds: [s.id, ...s.sectors.map((x) => x.id)], label: `${o.name} › ${s.name}` };
      const x = s.sectors.find((y) => y.id === id);
      if (x) return { value, areaIds: [x.id], label: `${o.name} › ${s.name} › ${x.name}` };
    }
  }
  return null;
}

/** Ids de los QR dentro de un filtro de ubicación (null = sin filtro). */
export async function qrIdsInScope(supabase: SupabaseClient, areaIds: string[] | null | undefined): Promise<string[] | null> {
  if (!areaIds) return null;
  if (!areaIds.length) return [];
  const { data } = await supabase.from("qr_codes").select("id").in("area_id", areaIds);
  return (data ?? []).map((q) => q.id as string);
}

/** Para «.in('qr_id', ids)» cuando el filtro no abarca ningún QR. */
export const NO_MATCH = ["00000000-0000-0000-0000-000000000000"];
