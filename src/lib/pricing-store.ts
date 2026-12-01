import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { DEFAULT_PRICING, parsePricing, type Pricing } from "@/lib/pricing";
import { createAdminClient } from "@/lib/supabase/admin";

export const PRICING_TAG = "pricing";

/**
 * Catálogo vigente (app_settings 'pricing'). Cacheado en el servidor; al
 * guardar en /admin/precios se invalida con updateTag(PRICING_TAG).
 * Si no hay nada guardado o la tabla aún no existe, usa DEFAULT_PRICING.
 */
export async function getPricing(): Promise<Pricing> {
  "use cache";
  cacheTag(PRICING_TAG);
  cacheLife("max");
  try {
    const { data } = await createAdminClient().from("app_settings").select("value").eq("key", "pricing").maybeSingle();
    return parsePricing(data?.value) ?? DEFAULT_PRICING;
  } catch {
    return DEFAULT_PRICING;
  }
}
