import Link from "next/link";
import { KeyRound, Users } from "lucide-react";
import { requireAccount } from "@/lib/account";
import {
  addDays,
  CONTACT_EMAIL,
  daysOverdue,
  fechaCorta,
  GRACE_DAYS,
  HOLD_AFTER_DAYS,
} from "@/lib/billing";

/** Enlaces del encabezado que dependen de la cuenta (va dentro de <Suspense>). */
export async function AccountNav() {
  const { account } = await requireAccount();
  return (
    <>
      {account.is_superadmin && (
        <Link href="/admin/cuentas" className="btn border-transparent px-2 text-muted" title="Cuentas de clientes">
          <Users size={16} />
          <span className="hidden sm:inline">Cuentas</span>
        </Link>
      )}
      <Link href="/admin/clave" className="btn border-transparent px-2 text-muted" title="Cambiar contraseña">
        <KeyRound size={16} />
        <span className="hidden sm:inline">Clave</span>
      </Link>
    </>
  );
}

/** Aviso de vencimiento / pago pendiente y de cambio de clave obligatorio. */
export async function AccountBanner() {
  const { account } = await requireAccount();
  const notes: { tone: "warn" | "danger"; text: React.ReactNode }[] = [];

  if (account.must_change_password) {
    notes.push({
      tone: "warn",
      text: (
        <>
          Estás usando una contraseña temporal.{" "}
          <Link href="/admin/clave" className="font-medium underline">
            Cámbiala ahora
          </Link>
          .
        </>
      ),
    });
  }

  const late = daysOverdue(account);
  const pay = <>Escribe a <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium underline">{CONTACT_EMAIL}</a> para renovar.</>;
  if (late !== null && account.paid_until) {
    const until = account.paid_until;
    if (late > -30 && late <= 0) {
      notes.push({
        tone: "warn",
        text: <>Tu plan vence el {fechaCorta(until)} ({-late === 0 ? "hoy" : `en ${-late} días`}). {pay}</>,
      });
    } else if (account.phase === "gracia") {
      notes.push({
        tone: "warn",
        text: (
          <>
            Tu plan venció el {fechaCorta(until)}. Todo sigue funcionando hasta el{" "}
            {fechaCorta(addDays(until, GRACE_DAYS))}; después el panel queda en solo lectura. {pay}
          </>
        ),
      });
    } else if (account.phase === "solo_lectura") {
      notes.push({
        tone: "danger",
        text: (
          <>
            Tu plan venció el {fechaCorta(until)}. El panel está en <strong>solo lectura</strong>. Desde el{" "}
            {fechaCorta(addDays(until, HOLD_AFTER_DAYS + 1))}, tus planos se abrirán con una espera de 2 min 30 s. {pay}
          </>
        ),
      });
    } else if (account.phase === "espera") {
      notes.push({
        tone: "danger",
        text: (
          <>
            Tu plan venció el {fechaCorta(until)}. Tus planos se abren con una <strong>espera de 2 min 30 s</strong>{" "}
            y el panel está en solo lectura. Al regularizar, todo vuelve a la normalidad de inmediato. {pay}
          </>
        ),
      });
    }
  }

  if (!notes.length) return null;
  return (
    <div className="mb-6 flex flex-col gap-2">
      {notes.map((n, i) => (
        <p
          key={i}
          className={`rounded-xl px-4 py-3 text-sm ${
            n.tone === "danger" ? "bg-red-50 text-danger" : "bg-warn-bg text-warn-fg"
          }`}
        >
          {n.text}
        </p>
      ))}
    </div>
  );
}
