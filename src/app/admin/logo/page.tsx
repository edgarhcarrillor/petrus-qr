import Link from "next/link";
import { Suspense } from "react";
import { requireAccount } from "@/lib/account";
import { CONTACT_EMAIL } from "@/lib/billing";
import { getOwnerLogo } from "@/lib/brand";
import { LogoForm } from "./logo-form";

export const metadata = { title: "Logo" };

export default function LogoPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/admin" className="text-sm text-muted hover:underline">
        ← Mis QR
      </Link>
      <h1 className="mb-1 mt-2 text-2xl font-semibold">Logo de la empresa</h1>
      <p className="mb-6 text-muted">
        Va en el centro de todos tus QR, dentro de un recuadro blanco. Si no subes un logo, el QR sale
        completo, sin nada al centro.
      </p>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Current />
      </Suspense>
    </div>
  );
}

async function Current() {
  const { supabase, user, account } = await requireAccount();
  if (!account.feat_logo) {
    return (
      <div className="card p-6 text-muted">
        Tu paquete no incluye el logo en el centro del QR. Para agregarlo, escribe a{" "}
        <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-brand underline">{CONTACT_EMAIL}</a>.
      </div>
    );
  }
  const logo = await getOwnerLogo(supabase, user.id);
  if (!account.editable) {
    return (
      <div className="card p-6 text-muted">
        No puedes cambiar el logo mientras la cuenta tenga un pago pendiente.
      </div>
    );
  }
  return <LogoForm ownerId={user.id} current={logo} />;
}
