"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function signIn(_prev: string | null, formData: FormData): Promise<string | null> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return "Ingresa correo y contraseña";
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return "Correo o contraseña incorrectos";
  // Primera entrada con la clave temporal que entregó el superadmin.
  const { data: acc } = await supabase
    .from("accounts")
    .select("must_change_password")
    .eq("owner_id", data.user.id)
    .maybeSingle();
  redirect(acc?.must_change_password ? "/admin/clave" : "/admin");
}
