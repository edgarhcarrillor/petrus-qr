import { BOARD_PLAN_SIZES, UNLIMITED_BOARDS } from "@/lib/boards";
import { DEFAULT_PRICING, FEATURE_INFO, TERM_LABEL, TERM_MONTHS } from "@/lib/pricing";

const FEATURE_FIELD = { logo: "feat_logo", search: "feat_search", feedback: "feat_feedback", jobs: "feat_jobs" } as const;

/** Campos comunes del paquete: planos, funciones incluidas y plazo. */
export function PackageFields({
  maxQr = 20,
  boardsPerQr = 20,
  featSearch = true,
  featLogo = true,
  featFeedback = false,
  featJobs = false,
  adjustService = false,
  termMonths = 12,
}: {
  maxQr?: number;
  boardsPerQr?: number;
  featSearch?: boolean;
  featLogo?: boolean;
  featFeedback?: boolean;
  featJobs?: boolean;
  adjustService?: boolean;
  termMonths?: number;
}) {
  const on = { logo: featLogo, search: featSearch, feedback: featFeedback, jobs: featJobs };
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="field">
          <span>Planos incluidos (máximo de QR)</span>
          <input name="max_qr" type="number" min={1} max={10000} defaultValue={maxQr} required list="package-sizes" />
          <datalist id="package-sizes">
            {DEFAULT_PRICING.tiers.map((t) => (
              <option key={t.maxQr} value={t.maxQr} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span>Tableros por QR</span>
          <input name="boards_per_qr" type="number" min={1} max={100000} defaultValue={boardsPerQr} required list="board-sizes" />
          <datalist id="board-sizes">
            {[...BOARD_PLAN_SIZES, UNLIMITED_BOARDS].map((n) => (
              <option key={n} value={n} label={n === UNLIMITED_BOARDS ? "Sin límite" : undefined} />
            ))}
          </datalist>
          <span className="text-xs text-muted">Tableros físicos que comparten un mismo QR. {UNLIMITED_BOARDS} = sin límite.</span>
        </label>
        <label className="field">
          <span>Plazo</span>
          <select name="term_months" defaultValue={termMonths}>
            {TERM_MONTHS.map((m) => (
              <option key={m} value={m}>
                {TERM_LABEL[m]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="mb-1 font-medium">Incluye</legend>
        {FEATURE_INFO.map((f) => (
          <Check key={f.key} name={FEATURE_FIELD[f.key]} checked={on[f.key]} label={f.name} />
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
