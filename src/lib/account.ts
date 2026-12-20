import "server-only";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canEdit, phaseOf, type Phase } from "@/lib/billing";

export type Account = {
  owner_id: string;
  /** Número permanente de la cuenta (migración 0011). Se muestra como PQ-1001. */
  account_no: number | null;
  company: string;
  contact_email: string | null;
  is_superadmin: boolean;
  max_qr: number;
  feat_search: boolean;
  feat_logo: boolean;
  adjust_service: boolean;
  feat_feedback: boolean;
  /** Trabajos de mantenimiento (migración 0012). */
  feat_jobs: boolean;
  /** Máximo de tableros físicos por QR (migración 0013). 10 000 o más = sin límite. */
  boards_per_qr: number;
  /** 'pendiente' = creada, esperando el pago (no entra ni edita). */
  status: "pendiente" | "activa";
  term_months: number;
  discount_pct: number;
  paid_until: string | null;
  must_change_password: boolean;
  notes: string | null;
  created_at: string;
} & BillingInfo;

/** Datos de contacto y facturación (migración 0006). Los edita el propio cliente. */
export type BillingInfo = {
  contact_name: string | null;
  contact_phone: string | null;
  billing_type: "empresa" | "persona";
  billing_name: string | null;
  billing_rut: string | null;
  billing_giro: string | null;
  billing_address: string | null;
  billing_comuna: string | null;
  billing_city: string | null;
  billing_email: string | null;
};

export const EMPTY_BILLING: BillingInfo = {
  contact_name: null,
  contact_phone: null,
  billing_type: "empresa",
  billing_name: null,
  billing_rut: null,
  billing_giro: null,
  billing_address: null,
  billing_comuna: null,
  billing_city: null,
  billing_email: null,
};

export type AccountState = Account & { phase: Phase; editable: boolean };

/**
 * Sesión + cuenta del usuario. Si el usuario no tiene fila en accounts
 * (no debería pasar: las crea el superadmin), queda sin permisos.
 */
export async function requireAccount() {
  const { supabase, user } = await requireUser();
  const { data } = await supabase.from("accounts").select("*").eq("owner_id", user.id).maybeSingle();
  const row: Account = (data as Account | null) ?? {
    ...EMPTY_BILLING,
    owner_id: user.id,
    account_no: null,
    company: "Cuenta sin configurar",
    contact_email: user.email ?? null,
    is_superadmin: false,
    max_qr: 0,
    feat_search: false,
    feat_logo: false,
    adjust_service: false,
    feat_feedback: false,
    feat_jobs: false,
    boards_per_qr: 0,
    status: "pendiente",
    term_months: 12,
    discount_pct: 0,
    paid_until: "1970-01-01",
    must_change_password: false,
    notes: null,
    created_at: new Date(0).toISOString(),
  };
  const account: AccountState = {
    ...row,
    phase: phaseOf(row),
    editable: row.status === "activa" && canEdit(row),
  };
  return { supabase, user, account };
}

/** Solo para el panel de cuentas. Cualquier otro usuario ve un 404. */
export async function requireSuperadmin() {
  const ctx = await requireAccount();
  if (!ctx.account.is_superadmin) notFound();
  return ctx;
}

/** Mensaje claro cuando la base rechaza un cambio por la cuenta o el paquete. */
export function friendlyDbError(error: { code?: string; message: string }) {
  if (error.code === "42501" || /row-level security/i.test(error.message)) {
    return "Tu cuenta está en solo lectura por un pago pendiente. Regulariza para volver a editar.";
  }
  return error.message;
}
