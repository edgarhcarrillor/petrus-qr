"use server";

import { revalidatePath, updateTag } from "next/cache";
import { requireSuperadmin } from "@/lib/account";
import { DEFAULT_PRICING, parsePricing, type Pricing } from "@/lib/pricing";
import { PRICING_TAG } from "@/lib/pricing-store";
import { createAdminClient } from "@/lib/supabase/admin";

export type SaveResult = { ok: true } | { ok: false; error: string };

/** Guarda el catálogo. Aplica de inmediato a /cotizar y a lo que se contrate desde ahora. */
export async function savePricing(input: Pricing): Promise<SaveResult> {
  await requireSuperadmin();
  const p = parsePricing(input);
  if (!p) return { ok: false, error: "Revisa los valores: tamaños distintos entre 1 y 9.999, precios y porcentajes enteros." };
  const { error } = await createAdminClient()
    .from("app_settings")
    .upsert({ key: "pricing", value: p });
  if (error) {
    return {
      ok: false,
      error: /app_settings/.test(error.message)
        ? "Falta ejecutar la migración 0008_precios.sql en Supabase."
        : error.message,
    };
  }
  updateTag(PRICING_TAG);
  revalidatePath("/cotizar");
  revalidatePath("/admin/precios");
  return { ok: true };
}

/** Vuelve a los precios por defecto del código. */
export async function resetPricing(): Promise<SaveResult> {
  return savePricing(DEFAULT_PRICING);
}
