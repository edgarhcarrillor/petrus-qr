"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { AreaIcon } from "@/components/area-icon";
import { AREA_KIND_LABEL, AREA_KINDS, SECTOR_KINDS, SITE_KINDS, type Area, type AreaKind, type Operation } from "@/lib/structure";
import {
  createArea,
  createOperation,
  deleteArea,
  deleteOperation,
  renameOperation,
  updateArea,
  type StructureResult,
} from "./actions";

type Removing = { kind: "op"; id: string; name: string } | { kind: "area"; id: string; name: string; sector: boolean };

export function StructureEditor({
  structure,
  qrCount,
  readOnly,
}: {
  structure: Operation[];
  qrCount: Record<string, number>;
  readOnly: boolean;
}) {
  const [removing, setRemoving] = useState<Removing | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const ask = (r: Removing) => {
    setRemoveError(null);
    setRemoving(r);
  };

  return (
    <div className="flex flex-col gap-5">
      {!structure.length && (
        <div className="card p-8 text-center text-sm text-muted">
          Aún no hay operaciones. Crea la primera (ej: «Minera Punta del Cobre»), luego sus sitios (Mina A, Planta A…) y,
          si hace falta, sus sectores (Superficie, Subterránea).
        </div>
      )}

      {structure.map((op) => (
        <section key={op.id} className="card">
          <OperationHeader op={op} readOnly={readOnly} onRemove={() => ask({ kind: "op", id: op.id, name: op.name })} />
          <ul className="divide-y divide-line">
            {op.sites.map((site) => (
              <li key={site.id}>
                <AreaRow area={site} qrs={qrCount[site.id] ?? 0} readOnly={readOnly} onRemove={() => ask({ kind: "area", id: site.id, name: site.name, sector: false })} />
                {site.sectors.length > 0 && (
                  <ul className="ml-12 border-l border-line">
                    {site.sectors.map((x) => (
                      <li key={x.id}>
                        <AreaRow area={x} qrs={qrCount[x.id] ?? 0} readOnly={readOnly} onRemove={() => ask({ kind: "area", id: x.id, name: x.name, sector: true })} />
                      </li>
                    ))}
                  </ul>
                )}
                {!readOnly && (
                  <div className="ml-12">
                    <NewArea operationId={op.id} parentId={site.id} />
                  </div>
                )}
              </li>
            ))}
          </ul>
          {!readOnly && <NewArea operationId={op.id} parentId={null} />}
        </section>
      ))}

      {!readOnly && <NewOperation />}

      {removing && (
        <ConfirmDialog
          title={`¿Quitar «${removing.name}»?`}
          confirmLabel="Sí, quitar"
          danger
          pending={busy}
          error={removeError}
          onCancel={() => setRemoving(null)}
          onConfirm={() =>
            start(async () => {
              const r = removing.kind === "op" ? await deleteOperation(removing.id) : await deleteArea(removing.id);
              if (r.ok) setRemoving(null);
              else setRemoveError(r.error);
            })
          }
        >
          <p>
            {removing.kind === "op"
              ? "Solo se puede quitar si no tiene sitios."
              : removing.sector
                ? "Solo se puede quitar si no tiene QR."
                : "Solo se puede quitar si no tiene sectores ni QR."}
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function Message({ result }: { result: StructureResult | null }) {
  return result && !result.ok ? <p className="w-full text-sm text-danger">{result.error}</p> : null;
}

const IconButton = ({ label, danger, onClick, children }: { label: string; danger?: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button
    type="button"
    className={`rounded p-1.5 text-muted ${danger ? "hover:bg-red-50 hover:text-danger" : "hover:bg-bg"}`}
    aria-label={label}
    onClick={onClick}
  >
    {children}
  </button>
);

function OperationHeader({ op, readOnly, onRemove }: { op: Operation; readOnly: boolean; onRemove: () => void }) {
  const [editing, setEditing] = useState(false);
  const [result, action, pending] = useActionState(async (prev: StructureResult | null, fd: FormData) => {
    const r = await renameOperation(op.id, prev, fd);
    if (r.ok) setEditing(false);
    return r;
  }, null);

  if (editing) {
    return (
      <form action={action} className="flex flex-wrap items-end gap-2 border-b border-line p-4">
        <label className="field min-w-52 flex-1">
          <span>Nombre de la operación</span>
          <input name="name" required maxLength={80} defaultValue={op.name} autoFocus />
        </label>
        <button className="btn btn-primary" disabled={pending}>
          Guardar
        </button>
        <button type="button" className="btn" onClick={() => setEditing(false)}>
          Cancelar
        </button>
        <Message result={result} />
      </form>
    );
  }
  return (
    <div className="flex items-center justify-between gap-2 border-b border-line p-4">
      <h2 className="text-lg font-semibold">{op.name}</h2>
      <span className="flex items-center gap-1">
        <Link href={`/admin?ubic=op:${op.id}`} className="mr-2 text-sm text-brand underline">
          Ver QR
        </Link>
        {!readOnly && (
          <>
            <IconButton label={`Renombrar ${op.name}`} onClick={() => setEditing(true)}>
              <Pencil size={15} />
            </IconButton>
            <IconButton label={`Quitar ${op.name}`} danger onClick={onRemove}>
              <Trash2 size={15} />
            </IconButton>
          </>
        )}
      </span>
    </div>
  );
}

function AreaFields({ area, sector }: { area?: Area; sector: boolean }) {
  const first = sector ? SECTOR_KINDS : SITE_KINDS;
  const kinds: AreaKind[] = [...first, ...AREA_KINDS.map((k) => k.key).filter((k) => !first.includes(k))];
  return (
    <>
      <label className="field min-w-44 flex-1">
        <span>{sector ? "Sector" : "Sitio"}</span>
        <input name="name" required maxLength={80} defaultValue={area?.name} placeholder={sector ? "Ej: Subterránea" : "Ej: Mina A"} />
      </label>
      <label className="field min-w-36">
        <span>Tipo</span>
        <select name="kind" defaultValue={area?.kind ?? first[0]}>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {AREA_KIND_LABEL[k]}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

function AreaRow({ area, qrs, readOnly, onRemove }: { area: Area; qrs: number; readOnly: boolean; onRemove: () => void }) {
  const sector = !!area.parent_id;
  const [editing, setEditing] = useState(false);
  const [result, action, pending] = useActionState(async (prev: StructureResult | null, fd: FormData) => {
    const r = await updateArea(area.id, prev, fd);
    if (r.ok) setEditing(false);
    return r;
  }, null);

  if (editing) {
    return (
      <form action={action} className="flex flex-wrap items-end gap-2 p-4">
        <AreaFields area={area} sector={sector} />
        <button className="btn btn-primary" disabled={pending}>
          Guardar
        </button>
        <button type="button" className="btn" onClick={() => setEditing(false)}>
          Cancelar
        </button>
        <Message result={result} />
      </form>
    );
  }
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-bg text-brand">
        <AreaIcon kind={area.kind} size={17} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block ${sector ? "" : "font-medium"}`}>{area.name}</span>
        <span className="block text-xs text-muted">
          {AREA_KIND_LABEL[area.kind]}
          {sector ? " · sector" : ""}
        </span>
      </span>
      <Link href={`/admin?ubic=area:${area.id}`} className="text-sm text-brand underline">
        {qrs} QR
      </Link>
      {!readOnly && (
        <span className="flex gap-1">
          <IconButton label={`Editar ${area.name}`} onClick={() => setEditing(true)}>
            <Pencil size={15} />
          </IconButton>
          <IconButton label={`Quitar ${area.name}`} danger onClick={onRemove}>
            <Trash2 size={15} />
          </IconButton>
        </span>
      )}
    </div>
  );
}

function NewArea({ operationId, parentId }: { operationId: string; parentId: string | null }) {
  const sector = !!parentId;
  const [open, setOpen] = useState(false);
  const [version, setVersion] = useState(0);
  const [result, action, pending] = useActionState(async (prev: StructureResult | null, fd: FormData) => {
    const r = await createArea(operationId, parentId, prev, fd);
    if (r.ok) setVersion((v) => v + 1);
    return r;
  }, null);

  if (!open) {
    return (
      <button
        type="button"
        className={`flex w-full items-center gap-2 px-4 text-sm text-brand hover:bg-bg ${sector ? "py-2" : "border-t border-line py-3"}`}
        onClick={() => setOpen(true)}
      >
        <Plus size={15} /> {sector ? "Agregar sector (superficie, subterránea…)" : "Agregar sitio (mina, planta…)"}
      </button>
    );
  }
  return (
    <form key={version} action={action} className={`flex flex-wrap items-end gap-2 p-4 ${sector ? "" : "border-t border-line"}`}>
      <AreaFields sector={sector} />
      <button className="btn btn-primary" disabled={pending}>
        Agregar
      </button>
      <button type="button" className="btn" onClick={() => setOpen(false)}>
        Cerrar
      </button>
      <Message result={result} />
    </form>
  );
}

function NewOperation() {
  const [version, setVersion] = useState(0);
  const [result, action, pending] = useActionState(async (prev: StructureResult | null, fd: FormData) => {
    const r = await createOperation(prev, fd);
    if (r.ok) setVersion((v) => v + 1);
    return r;
  }, null);
  return (
    <form key={version} action={action} className="card flex flex-wrap items-end gap-2 p-4">
      <label className="field min-w-52 flex-1">
        <span>Nueva operación</span>
        <input name="name" required maxLength={80} placeholder="Ej: Minera Punta del Cobre" />
      </label>
      <button className="btn btn-primary" disabled={pending}>
        <Plus size={16} /> Crear operación
      </button>
      <Message result={result} />
    </form>
  );
}
