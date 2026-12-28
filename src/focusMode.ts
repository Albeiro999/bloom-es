// Modo concentración: silencia los avisos de Bloom y oculta el Dock.

/** ¿Se puede asomar la Island por un aviso? `force` es para lo que tiene que sonar siempre (temporizador). */
export function peekAllowed(focusMode: boolean, force = false): boolean {
	return !focusMode || force;
}

/** Modo del Dock que se le pide al backend: con concentración nunca reserva espacio (fixed). */
export function effectiveDockMode(mode: string, focusMode: boolean): string {
	return focusMode ? "peek" : mode;
}

/**
 * Los avisos que la Isla muestra sola, con la clave que los apaga. La lista de Ajustes
 * y «No mostrar más» salen de acá. Los recordatorios y el temporizador no están: los
 * puso la persona y siempre suenan.
 */
export const NOTICES = [
	{ id: "charger", key: "bloom-notice-charger", byDefault: true },
	{ id: "lowBattery", key: "bloom-notice-low-battery", byDefault: true },
	{ id: "devices", key: "bloom-notice-devices", byDefault: true },
	{ id: "music", key: "bloom-notice-music", byDefault: true },
	// Solo si el idioma del teclado está junto al reloj.
	{ id: "capsLock", key: "bloom-notice-caps-lock", byDefault: true },
	{ id: "update", key: "bloom-show-update-indicator", byDefault: true },
	{ id: "agents", key: "bloom-agent-alerts-enabled", byDefault: true },
	{ id: "transfers", key: "bloom-notch-transfers-enabled", byDefault: false },
	{ id: "captures", key: "bloom-captures-enabled", byDefault: false },
	{ id: "greeting", key: "bloom-day-greeting", byDefault: false }
] as const;

export type NoticeId = (typeof NOTICES)[number]["id"];

/** ¿Está prendido ese aviso? `read` lee un ajuste guardado. */
export function noticeOn(
	id: NoticeId,
	read: (key: string) => string | null = (key) => localStorage.getItem(key)
): boolean {
	const { key, byDefault } = NOTICES.find((notice) => notice.id === id)!;
	return (read(key) ?? String(byDefault)) === "true";
}

/** La puerta de todos los avisos: prendido en Ajustes y sin concentración. */
export const noticeAllowed = (id: NoticeId, focusMode: boolean) =>
	peekAllowed(focusMode) && noticeOn(id);
