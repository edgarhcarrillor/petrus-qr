import { PHASE_LABEL, type Phase } from "@/lib/billing";

export function PhaseBadge({ phase }: { phase: Phase }) {
  const cls =
    phase === "al_dia"
      ? "bg-green-50 text-ok"
      : phase === "gracia"
        ? "bg-warn-bg text-warn-fg"
        : "bg-red-50 text-danger";
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>{PHASE_LABEL[phase]}</span>;
}
