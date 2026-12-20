import Link from "next/link";
import { Building2, CircleUserRound, Inbox, LayoutDashboard, MessageSquareWarning, Network, QrCode, Tags, Users, Wrench } from "lucide-react";
import { requireAccount } from "@/lib/account";
import { firstName } from "@/lib/account-code";
import { countOpenRequests } from "@/lib/requests";
import {
  addDays,
  CONTACT_EMAIL,
  daysOverdue,
  fechaCorta,
  GRACE_DAYS,
  HOLD_AFTER_DAYS,
} from "@/lib/billing";

function NavLink({
  href,
  title,
  icon: Icon,
  badge = 0,
  children,
}: {
  href: string;
  title: string;
  icon: typeof Users;
  /** Contador en rojo (se ve también en el teléfono). */
  badge?: number;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className="btn border-transparent px-2 text-muted" title={title}>
      <Icon size={16} />
      <span className="hidden sm:inline">{children}</span>
      {badge > 0 && (
        <span className="-ml-1 rounded-full bg-danger px-1.5 py-0.5 text-xs font-semibold text-white sm:ml-0">{badge}</span>
      )}
    </Link>
  );
}

/** Enlaces del encabezado según el tipo de cuenta (va dentro de <Suspense>). */
export async function AccountNav() {
  const { supabase, account } = await requireAccount();
  const open = account.is_superadmin ? await countOpenRequests() : 0;
  // Avisos de técnicos sin leer (RLS: solo los del dueño).
  const fresh = account.is_superadmin
    ? 0
    : ((await supabase.from("field_reports").select("id", { count: "exact", head: true }).eq("status", "nuevo")).count ?? 0);
  return (
    <>
      <span
        className="mr-2 hidden max-w-48 items-center gap-1.5 truncate border-r border-line pr-3 text-sm text-muted md:inline-flex"
        title={account.is_superadmin ? "Administración" : account.company}
      >
        <Building2 size={15} className="shrink-0" />
        <span className="truncate">
          {firstName(account.contact_name)
            ? `Hola, ${firstName(account.contact_name)}`
            : account.is_superadmin
              ? "Administración"
              : account.company}
        </span>
      </span>
      {account.is_superadmin ? (
        <>
          <NavLink href="/admin" title="Panel de la plataforma" icon={LayoutDashboard}>
            Panel
          </NavLink>
          <NavLink href="/admin/solicitudes" title="Solicitudes y contactos por atender" icon={Inbox} badge={open}>
            Solicitudes
          </NavLink>
          <NavLink href="/admin/cuentas" title="Cuentas de clientes" icon={Users}>
            Cuentas
          </NavLink>
          <NavLink href="/admin/precios" title="Precios de los paquetes" icon={Tags}>
            Precios
          </NavLink>
        </>
      ) : (
        <>
          <NavLink href="/admin" title="Mis QR" icon={QrCode}>
            Mis QR
          </NavLink>
          <NavLink href="/admin/estructura" title="Operaciones, minas, plantas y sectores" icon={Network}>
            Estructura
          </NavLink>
          {(account.feat_feedback || fresh > 0) && (
            <NavLink href="/admin/avisos" title="Avisos de los técnicos en terreno" icon={MessageSquareWarning} badge={fresh}>
              Avisos
            </NavLink>
          )}
          {account.feat_jobs && (
            <NavLink href="/admin/trabajos" title="Trabajos de mantenimiento por tablero" icon={Wrench}>
              Trabajos
            </NavLink>
          )}
        </>
      )}
      <NavLink href="/admin/cuenta" title="Mi cuenta: membresía, facturación, logo y contraseña" icon={CircleUserRound}>
        Mi cuenta
      </NavLink>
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
