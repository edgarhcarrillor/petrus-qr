import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export type QuoteRequest = {
  id: string;
  kind: "nueva" | "ampliacion";
  status: "pendiente" | "cuenta_creada" | "activada" | "descartada";
  owner_id: string | null;
  max_qr: number;
  feat_logo: boolean;
  feat_search: boolean;
  feat_feedback: boolean;
  feat_jobs: boolean;
  adjust_service: boolean;
  term_months: number;
  discount_pct: number;
  monthly_clp: number;
  total_clp: number;
  months_charged: number | null;
  summary: string;
  company: string | null;
  contact_name: string | null;
  email: string | null;
  phone: string | null;
  billing_type: "empresa" | "persona" | null;
  billing_rut: string | null;
  message: string | null;
  referrer: string | null;
  created_at: string;
};

export const REQUEST_STATUS_LABEL: Record<QuoteRequest["status"], string> = {
  pendiente: "Pendiente",
  cuenta_creada: "Cuenta creada · esperando pago",
  activada: "Activada",
  descartada: "Descartada",
};

/** Solicitudes y contactos de la página promocional que requieren acción. Solo superadmin. */
export async function countOpenRequests() {
  const db = createAdminClient();
  const [quotes, leads] = await Promise.all([
    db.from("quote_requests").select("id", { count: "exact", head: true }).eq("status", "pendiente"),
    db.from("leads").select("id", { count: "exact", head: true }).eq("status", "nuevo"),
  ]);
  return (quotes.count ?? 0) + (leads.count ?? 0);
}

/** Interesado que dejó sus datos en la página promocional (/). */
export type Lead = {
  id: string;
  name: string;
  company: string | null;
  email: string;
  phone: string | null;
  role: string | null;
  message: string | null;
  referrer: string | null;
  status: "nuevo" | "contactado" | "descartado";
  created_at: string;
};

export async function getRequest(id: string): Promise<QuoteRequest | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await createAdminClient().from("quote_requests").select("*").eq("id", id).maybeSingle();
  return (data as QuoteRequest | null) ?? null;
}
