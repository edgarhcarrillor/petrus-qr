import type { Operation } from "@/lib/structure";

/** Filtro por ubicación (campo «ubic»): operación completa, sitio (con sus sectores) o sector. */
export function ScopeSelect({ structure, value }: { structure: Operation[]; value?: string | null }) {
  return (
    <select name="ubic" defaultValue={value ?? ""}>
      <option value="">Todas las ubicaciones</option>
      {structure.map((o) => (
        <optgroup key={o.id} label={o.name}>
          <option value={`op:${o.id}`}>{o.name} (toda la operación)</option>
          {o.sites.flatMap((s) => [
            <option key={s.id} value={`area:${s.id}`}>
              {s.name}
              {s.sectors.length ? " (todo)" : ""}
            </option>,
            ...s.sectors.map((x) => (
              <option key={x.id} value={`area:${x.id}`}>
                {s.name} › {x.name}
              </option>
            )),
          ])}
        </optgroup>
      ))}
    </select>
  );
}
