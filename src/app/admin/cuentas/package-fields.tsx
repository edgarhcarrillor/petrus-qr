import { PACKAGE_SIZES } from "@/lib/billing";

/** Campos comunes del paquete: cantidad de planos y funciones incluidas. */
export function PackageFields({
  maxQr = 5,
  featSearch = true,
  featLogo = true,
  adjustService = false,
}: {
  maxQr?: number;
  featSearch?: boolean;
  featLogo?: boolean;
  adjustService?: boolean;
}) {
  return (
    <>
      <label className="field">
        <span>Planos incluidos (máximo de QR)</span>
        <input name="max_qr" type="number" min={1} max={10000} defaultValue={maxQr} required list="package-sizes" />
        <datalist id="package-sizes">
          {PACKAGE_SIZES.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
      </label>
      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="mb-1 font-medium">Incluye</legend>
        <Check name="feat_search" checked={featSearch} label="Buscador de marquillas (planos eléctricos interactivos)" />
        <Check name="feat_logo" checked={featLogo} label="Logo de la empresa en el centro del QR" />
        <Check name="adjust_service" checked={adjustService} label="Petrus ajusta los planos (servicio)" />
      </fieldset>
    </>
  );
}

function Check({ name, checked, label }: { name: string; checked: boolean; label: string }) {
  return (
    <label className="flex items-center gap-3">
      <input name={name} type="checkbox" defaultChecked={checked} className="size-4 accent-brand" />
      {label}
    </label>
  );
}
