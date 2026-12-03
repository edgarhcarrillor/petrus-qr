"use client";

import { useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { deleteQr, setQrActive, updateQrMeta } from "../../actions";

export function Settings({
  qrId,
  title,
  description,
  clientLabel,
  boardSerial,
  boardLocation,
  showLogo,
  hasLogo,
  featLogo,
  featSearch,
  featFeedback,
  searchEnabled,
  feedbackEnabled,
  readOnly,
  isActive,
}: {
  qrId: string;
  title: string;
  description: string | null;
  clientLabel: string | null;
  boardSerial: string | null;
  boardLocation: string | null;
  showLogo: boolean;
  hasLogo: boolean;
  featLogo: boolean;
  featSearch: boolean;
  featFeedback: boolean;
  searchEnabled: boolean;
  feedbackEnabled: boolean;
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
          <span>Cliente / instalación</span>
          <input name="client_label" defaultValue={clientLabel ?? ""} maxLength={80} placeholder="Ej: Minera Norte — Planta 2" />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="field">
            <span>N° de serie del tablero</span>
            <input name="board_serial" defaultValue={boardSerial ?? ""} maxLength={60} placeholder="Ej: 2651" autoCapitalize="characters" />
          </label>
          <label className="field">
            <span>Ubicación</span>
            <input name="board_location" defaultValue={boardLocation ?? ""} maxLength={160} placeholder="Ej: Sala eléctrica, piso 3" />
          </label>
        </div>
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
        {featFeedback && (
          <label className="flex items-start gap-3 text-sm">
            <input name="feedback_enabled" type="checkbox" defaultChecked={feedbackEnabled} className="mt-0.5 size-4 accent-brand" />
            <span>
              <span className="font-medium">Retroalimentación de terreno</span>
              <span className="block text-muted">Muestra el botón «Reportar» para que los técnicos dejen avisos.</span>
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
