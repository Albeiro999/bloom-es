// Modo concentración: silencia los avisos de Bloom y oculta el Dock.

/** ¿Se puede asomar la Island por un aviso? `force` es para lo que tiene que sonar siempre (temporizador). */
export function peekAllowed(focusMode: boolean, force = false): boolean {
	return !focusMode || force;
}

/** Modo del Dock que se le pide al backend: con concentración nunca reserva espacio (fixed). */
export function effectiveDockMode(mode: string, focusMode: boolean): string {
	return focusMode ? "peek" : mode;
}
