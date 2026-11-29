import { startTransition, type FormEvent } from "react";

/**
 * onSubmit que llama a la acción de useActionState SIN que React vacíe el
 * formulario al terminar (si hay un error, el usuario no pierde lo escrito).
 */
export function submitKeepingValues(action: (fd: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => action(fd));
  };
}
