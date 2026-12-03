/** Código visible de la cuenta: «PQ-1001». No cambia aunque cambie el correo. */
export function accountCode(no: number | null | undefined) {
  return no ? `PQ-${no}` : "—";
}

/** Lee un código escrito por el usuario («pq-1001», «1001») y devuelve el número. */
export function parseAccountCode(v: string): number | null {
  const m = v.trim().toUpperCase().match(/^(?:PQ-?)?(\d{1,9})$/);
  return m ? Number(m[1]) : null;
}

/** Primer nombre para el saludo («Hola, Edgar»); null si aún no lo indica. */
export function firstName(contactName: string | null | undefined) {
  const n = contactName?.trim().split(/\s+/)[0];
  return n ? n.charAt(0).toUpperCase() + n.slice(1) : null;
}
