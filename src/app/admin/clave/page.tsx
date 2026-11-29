import Link from "next/link";
import { PasswordForm } from "./password-form";

export const metadata = { title: "Contraseña" };

export default function ClavePage() {
  return (
    <div className="mx-auto max-w-md">
      <Link href="/admin" className="text-sm text-muted hover:underline">
        ← Mis QR
      </Link>
      <h1 className="mb-6 mt-2 text-2xl font-semibold">Cambiar contraseña</h1>
      <PasswordForm />
    </div>
  );
}
