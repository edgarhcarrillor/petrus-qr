import "server-only";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canEdit, phaseOf, type Phase } from "@/lib/billing";

export type Account = {
  owner_id: string;
  company: string;
  contact_email: string | null;
  is_superadmin: boolean;
  max_qr: number;
  feat_search: boolean;
  feat_logo: boolean;
  adjust_service: boolean;
  paid_until: string | null;
  must_change_password: boolean;
  notes: string | null;
  created_at: string;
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
    owner_id: user.id,
    company: "Cuenta sin configurar",
    contact_email: user.email ?? null,
    is_superadmin: false,
    max_qr: 0,
    feat_search: false,
    feat_logo: false,
    adjust_service: false,
    paid_until: "1970-01-01",
    must_change_password: false,
    notes: null,
    created_at: new Date(0).toISOString(),
  };
  const account: AccountState = { ...row, phase: phaseOf(row), editable: canEdit(row) };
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
