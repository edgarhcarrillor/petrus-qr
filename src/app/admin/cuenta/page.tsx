import Link from "next/link";
import { Suspense } from "react";
import { KeyRound } from "lucide-react";
import { requireAccount } from "@/lib/account";
import { accountCode, firstName } from "@/lib/account-code";
import { EmailChangeForm, NameForm } from "./identity-forms";
import { CONTACT_EMAIL } from "@/lib/billing";
import { getOwnerLogo } from "@/lib/brand";
import { BillingForm } from "./billing-form";
import { LogoForm } from "./logo-form";
import { Membership } from "./membership";
import { getPricing } from "@/lib/pricing-store";

export const metadata = { title: "Mi cuenta" };

export default function CuentaPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-6 text-2xl font-semibold">Mi cuenta</h1>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Content />
      </Suspense>
    </div>
  );
}

async function Content() {
  const { supabase, user, account: a } = await requireAccount();

  const name = firstName(a.contact_name);
  const access = (
    <section className="card flex flex-col gap-4 p-5">
      <div>
        <p className="text-xl font-semibold">{name ? `Hola, ${name}` : "Hola"}</p>
        {!name && <p className="text-sm text-muted">Escribe tu nombre para que te saludemos.</p>}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
        <dt className="text-muted">Código de cuenta</dt>
        <dd>
          <span className="font-mono font-semibold">{accountCode(a.account_no)}</span>
          <span className="ml-2 text-xs text-muted">no cambia aunque cambie el correo</span>
        </dd>
        <dt className="text-muted">Empresa</dt>
        <dd>{a.company}</dd>
        <dt className="text-muted">Correo de acceso</dt>
        <dd className="break-all font-medium">{user.email}</dd>
      </dl>
      <NameForm current={a.contact_name} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Link href="/admin/clave" className="btn">
          <KeyRound size={15} /> Cambiar contraseña
        </Link>
        {!a.is_superadmin && <EmailChangeForm />}
      </div>
    </section>
  );

  if (a.is_superadmin) {
    return <div className="flex flex-col gap-6">{access}</div>;
  }

  const [{ count }, logo, openReq, pricing] = await Promise.all([
    supabase.from("qr_codes").select("id", { count: "exact", head: true }),
    a.feat_logo ? getOwnerLogo(supabase, user.id) : Promise.resolve(null),
    supabase.from("quote_requests").select("summary, total_clp").eq("status", "pendiente").limit(1),
    getPricing(),
  ]);

  return (
    <div className="flex flex-col gap-6">
      {access}

      <Membership account={a} pricing={pricing} used={count ?? 0} openRequest={openReq.data?.[0] ?? null} />

      <section className="card p-5">
        <h2 className="mb-1 font-semibold">Contacto y facturación</h2>
        <p className="mb-4 text-sm text-muted">Con estos datos emitimos la factura o boleta de tu membresía.</p>
        <BillingForm account={a} />
      </section>

      <section id="logo" className="scroll-mt-6">
        <h2 className="mb-1 font-semibold">Logo en los QR</h2>
        {!a.feat_logo ? (
          <p className="card p-5 text-sm text-muted">
            Tu membresía no incluye el logo en el centro del QR. Para agregarlo, escribe a{" "}
            <a href={`mailto:${CONTACT_EMAIL}`} className="underline">
              {CONTACT_EMAIL}
            </a>
            .
          </p>
        ) : !a.editable ? (
          <p className="card p-5 text-sm text-muted">
            No puedes cambiar el logo mientras la cuenta tenga un pago pendiente.
          </p>
        ) : (
          <>
            <p className="mb-4 text-sm text-muted">
              Va en el centro de todos tus QR, dentro de un recuadro blanco. Sin logo, el QR sale completo.
            </p>
            <LogoForm ownerId={user.id} current={logo} />
          </>
        )}
      </section>
    </div>
  );
}
