import { FEATURES, TERMS, TIERS } from "@/lib/pricing";

const FEATURE_FIELD = { logo: "feat_logo", search: "feat_search", feedback: "feat_feedback" } as const;

/** Campos comunes del paquete: planos, funciones incluidas y plazo. */
export function PackageFields({
  maxQr = 20,
  featSearch = true,
  featLogo = true,
  featFeedback = false,
  adjustService = false,
  termMonths = 12,
}: {
  maxQr?: number;
  featSearch?: boolean;
  featLogo?: boolean;
  featFeedback?: boolean;
  adjustService?: boolean;
  termMonths?: number;
}) {
  const on = { logo: featLogo, search: featSearch, feedback: featFeedback };
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field">
          <span>Planos incluidos (máximo de QR)</span>
          <input name="max_qr" type="number" min={1} max={10000} defaultValue={maxQr} required list="package-sizes" />
          <datalist id="package-sizes">
            {TIERS.map((t) => (
              <option key={t.maxQr} value={t.maxQr} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span>Plazo</span>
          <select name="term_months" defaultValue={termMonths}>
            {TERMS.map((t) => (
              <option key={t.months} value={t.months}>
                {t.label} {t.discountPct ? `(−${t.discountPct}%)` : ""}
              </option>
            ))}
          </select>
        </label>
      </div>
      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="mb-1 font-medium">Incluye</legend>
        {FEATURES.map((f) => (
          <Check key={f.key} name={FEATURE_FIELD[f.key]} checked={on[f.key]} label={`${f.name} (+${f.pct}%)`} />
        ))}
        <Check name="adjust_service" checked={adjustService} label="Petrus ajusta los planos (servicio aparte)" />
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
