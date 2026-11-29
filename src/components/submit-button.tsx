"use client";

import { useFormStatus } from "react-dom";

/** Botón de envío que se bloquea mientras el formulario se procesa (evita dobles envíos). */
export function SubmitButton({
  children,
  pendingText,
  className = "btn btn-primary",
}: {
  children: React.ReactNode;
  pendingText: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button className={className} disabled={pending}>
      {pending ? pendingText : children}
    </button>
  );
}
