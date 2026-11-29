import { cacheLife } from "next/cache";
import { CONTACT_EMAIL } from "@/lib/billing";

/** Año actual, cacheado (con Cache Components no se puede leer la hora en el shell estático). */
async function Year() {
  "use cache";
  cacheLife("days");
  return <>{new Date().getFullYear()}</>;
}

/** Pie de página del panel y de las páginas públicas (no del visor de planos). */
export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 py-6 text-xs text-muted sm:flex-row sm:items-start sm:justify-between">
        <div className="max-w-xl space-y-1.5">
          <p className="font-medium text-fg">
            Petrus QR · <span className="italic">duro como la roca</span>
          </p>
          <p>
            Plataforma de uso exclusivo para clientes con servicio contratado. El acceso es personal e
            intransferible. Los planos y documentos publicados pertenecen a sus respectivos propietarios y
            no pueden reproducirse ni distribuirse sin su autorización.
          </p>
        </div>
        <div className="space-y-1.5 sm:text-right">
          <p>
            © <Year /> Petrus Tech Group. Todos los derechos reservados.
          </p>
          <p>
            <a href="/cotizar" className="font-medium text-brand underline">
              Cotiza tu paquete
            </a>
          </p>
          <p>
            Ventas y soporte:{" "}
            <a href={`mailto:${CONTACT_EMAIL}`} className="underline hover:text-fg">
              {CONTACT_EMAIL}
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
