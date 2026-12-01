/**
 * Contexto del visor que lee el botón «Reportar» del encabezado (otro
 * componente) al abrirse: qué hoja se ve y qué marquilla se buscó, para que
 * el aviso del técnico llegue con eso ya rellenado.
 */
export type ViewerContext = { page?: string; marquilla?: string };

let current: ViewerContext = {};

export function publishViewer(patch: ViewerContext) {
  current = { ...current, ...patch };
}

export function readViewer(): ViewerContext {
  return current;
}
