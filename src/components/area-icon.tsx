import { Building2, Factory, Layers, Mountain, Pickaxe, type LucideIcon } from "lucide-react";
import type { AreaKind } from "@/lib/structure";

const ICON: Record<AreaKind, LucideIcon> = {
  mina: Pickaxe,
  planta: Factory,
  subterranea: Layers,
  superficie: Mountain,
  otra: Building2,
};

/** Ícono del tipo de sitio o sector. */
export function AreaIcon({ kind, size = 16 }: { kind: AreaKind; size?: number }) {
  const Icon = ICON[kind] ?? Building2;
  return <Icon size={size} />;
}
