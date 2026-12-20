import type { Operation } from "@/lib/structure";
import { placeOptions } from "@/lib/structure";

/** Dónde va el QR: sitio o sector de una operación (campo «area_id»). */
export function PlaceSelect({ structure, value }: { structure: Operation[]; value?: string | null }) {
  const groups = placeOptions(structure).filter((g) => g.places.length);
  return (
    <select name="area_id" defaultValue={value ?? ""}>
      <option value="">Sin ubicación</option>
      {groups.map((g) => (
        <optgroup key={g.operation} label={g.operation}>
          {g.places.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
