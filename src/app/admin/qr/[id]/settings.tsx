"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PlaceSelect } from "@/components/place-select";
import type { Operation } from "@/lib/structure";
import { deleteQr, setQrActive, updateQrMeta } from "../../actions";

export function Settings({
  qrId,
  title,
  description,
  areaId,
  structure,
  showLogo,
  hasLogo,
  featLogo,
  featSearch,
  featFeedback,
  searchEnabled,
  feedbackEnabled,
  serialRequired,
  readOnly,
  isActive,
}: {
  qrId: string;
  title: string;
  description: string | null;
  areaId: string | null;
  structure: Operation[];
  showLogo: boolean;
  hasLogo: boolean;
  featLogo: boolean;
  featSearch: boolean;
  featFeedback: boolean;
  searchEnabled: boolean;
  feedbackEnabled: boolean;
  serialRequired: boolean;
  readOnly: boolean;
  isActive: boolean;
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [ask, setAsk] = useState<"pause" | "activate" | "delete" | null>(null);

  return (
    <div className="card flex flex-col gap-5 p-5">
      <form
        action={(fd) =>
          start(async () => {
            const r = await updateQrMeta(qrId, fd);
            setMsg(r.ok ? { ok: true, text: "Guardado" } : { ok: false, text: r.error });
          })
        }
        className="flex flex-col gap-3"
      >
        <h2 className="font-semibold">Datos del QR</h2>
        <label className="field">
          <span>Nombre</span>
          <input name="title" defaultValue={title} required maxLength={120} />
        </label>
        <label className="field">
          <span>Ubicación (operación › sitio › sector)</span>
          <PlaceSelect structure={structure} value={areaId} />
          <Link href="/admin/estructura" className="text-xs font-normal text-brand underline">
            Editar la estructura
          </Link>
        </label>
        <label className="field">
          <span>Descripción interna</span>
          <textarea name="description" defaultValue={description ?? ""} rows={2} maxLength={1000} />
        </label>
        {!featLogo && <input type="hidden" name="show_logo" value={showLogo ? "on" : ""} />}
        {featLogo && <label className="flex items-start gap-3 text-sm">
          <input name="show_logo" type="checkbox" defaultChecked={showLogo} className="mt-0.5 size-4 accent-brand" />
          <span>
            <span className="font-medium">Mostrar el logo en el centro del QR</span>
            <span className="block text-muted">
              {hasLogo ? "Usa el logo de la empresa." : "Aún no hay logo: súbelo en «Mi cuenta»."}
            </span>
          </span>
        </label>}
        {!featSearch && <input type="hidden" name="search_enabled" value={searchEnabled ? "on" : ""} />}
        {featSearch && (
          <label className="flex items-start gap-3 text-sm">
            <input name="search_enabled" type="checkbox" defaultChecked={searchEnabled} className="mt-0.5 size-4 accent-brand" />
            <span>
              <span className="font-medium">Buscador de marquillas</span>
              <span className="block text-muted">
                El técnico busca una marquilla y el plano lo lleva a ella. Solo funciona en PDF marcados como plano
                eléctrico al publicarlos.
              </span>
            </span>
          </label>
        )}
        {!featFeedback && <input type="hidden" name="feedback_enabled" value={feedbackEnabled ? "on" : ""} />}
        {!featFeedback && <input type="hidden" name="report_serial_required" value={serialRequired ? "on" : ""} />}
        {featFeedback && (
          <label className="flex items-start gap-3 text-sm">
            <input name="feedback_enabled" type="checkbox" defaultChecked={feedbackEnabled} className="mt-0.5 size-4 accent-brand" />
            <span>
              <span className="font-medium">Retroalimentación de terreno</span>
              <span className="block text-muted">Muestra el botón «Reportar» para que los técnicos dejen avisos.</span>
            </span>
          </label>
        )}
        {featFeedback && (
          <label className="flex items-start gap-3 text-sm">
            <input name="report_serial_required" type="checkbox" defaultChecked={serialRequired} className="mt-0.5 size-4 accent-brand" />
            <span>
              <span className="font-medium">Pedir el N° de serie de la placa para reportar</span>
              <span className="block text-muted">
                Contra avisos falsos: el técnico escribe el serial que ve en el tablero y solo se acepta si es uno de
                los tableros de este QR. La lista de seriales deja de mostrarse en el visor.
              </span>
            </span>
          </label>
        )}
        {msg && <p className={`text-sm ${msg.ok ? "text-ok" : "text-danger"}`}>{msg.text}</p>}
        <button className="btn self-start" disabled={pending || readOnly}>
          Guardar
        </button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <div>
          <p className="text-sm font-medium">{isActive ? "QR activo" : "QR pausado"}</p>
          <p className="text-xs text-muted">
            {isActive ? "Muestra su contenido al escanearlo." : "Al escanearlo dice «no disponible»."}
          </p>
        </div>
        <button className="btn" disabled={pending || readOnly} onClick={() => setAsk(isActive ? "pause" : "activate")}>
          {isActive ? "Pausar" : "Activar"}
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="text-xs text-muted">Borrar elimina el QR, su historial y archivos. Los QR impresos dejarán de funcionar.</p>
        <button className="btn btn-danger" disabled={pending} onClick={() => setAsk("delete")}>
          Borrar QR
        </button>
      </div>

      {ask === "pause" && (
        <ConfirmDialog
          title={`¿Pausar «${title}»?`}
          confirmLabel="Sí, pausar"
          pending={pending}
          onCancel={() => setAsk(null)}
          onConfirm={() => start(async () => { await setQrActive(qrId, false); setAsk(null); })}
        >
          <p>
            <strong className="text-fg">Nadie podrá ver el contenido</strong> mientras esté pausado: quien escanee el QR
            impreso o abra un enlace compartido verá «No disponible».
          </p>
          <p>No se borra nada. Puedes volver a activarlo cuando quieras.</p>
        </ConfirmDialog>
      )}
      {ask === "activate" && (
        <ConfirmDialog
          title={`¿Activar «${title}»?`}
          confirmLabel="Sí, activar"
          pending={pending}
          onCancel={() => setAsk(null)}
          onConfirm={() => start(async () => { await setQrActive(qrId, true); setAsk(null); })}
        >
          <p>Quien escanee el QR volverá a ver el contenido publicado de inmediato.</p>
        </ConfirmDialog>
      )}
      {ask === "delete" && (
        <ConfirmDialog
          title={`¿Borrar «${title}» para siempre?`}
          confirmLabel="Borrar definitivamente"
          danger
          typeToConfirm={title}
          pending={pending}
          onCancel={() => setAsk(null)}
          onConfirm={() => start(() => deleteQr(qrId))}
        >
          <p>
            <strong className="text-fg">Esto no se puede deshacer.</strong> Se eliminan el QR, todas sus versiones y
            archivos de planos, y sus estadísticas de escaneo. Los avisos de terreno, con sus fotos e historial, se
            conservan en «Avisos».
          </p>
          <p>
            <strong className="text-fg">Los QR impresos dejarán de funcionar</strong> y no se pueden recuperar. Si solo
            quieres ocultarlo por un tiempo, usa «Pausar».
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
