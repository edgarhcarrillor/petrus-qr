"use client";

import { useState } from "react";
import { cleanRut, formatRut, isValidRut } from "@/lib/rut";

/**
 * RUT chileno con formato automático mientras se escribe
 * (76767953k → 76.767.953-K) y aviso si el dígito verificador no calza.
 */
export function RutInput({
  name,
  defaultValue = "",
  required,
  placeholder = "76.123.456-7",
}: {
  name: string;
  defaultValue?: string;
  required?: boolean;
  placeholder?: string;
}) {
  const [value, setValue] = useState(defaultValue ? formatRut(defaultValue) : "");
  const [touched, setTouched] = useState(false);
  const raw = cleanRut(value);
  const invalid = touched && raw.length > 0 && !isValidRut(raw);

  return (
    <>
      <input
        name={name}
        value={value}
        required={required}
        placeholder={placeholder}
        inputMode="text"
        autoComplete="off"
        maxLength={12}
        aria-invalid={invalid}
        onChange={(e) => {
          const r = cleanRut(e.target.value).slice(0, 9);
          // Con 1 carácter aún no hay dígito verificador: se deja tal cual.
          setValue(r.length > 1 ? formatRut(r) : r);
        }}
        onBlur={() => setTouched(true)}
        className={invalid ? "border-danger! focus:ring-danger/20!" : undefined}
      />
      {invalid && <span className="text-xs font-normal text-danger">RUT no válido: revisa el dígito verificador.</span>}
      {!invalid && raw.length > 1 && isValidRut(raw) && <span className="text-xs font-normal text-ok">RUT válido ✓</span>}
    </>
  );
}
