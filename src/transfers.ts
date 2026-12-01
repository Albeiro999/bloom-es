// Progreso de descargas y copias: el backend manda `transfer-update` cada segundo.

export type TransferUpdate = {
	id: string;
	kind: "download" | "copy";
	name: string;
	bytes: number;
	percent: number | null;
	done: boolean;
};

export type Transfer = {
	id: string;
	kind: "download" | "copy";
	name: string;
	bytes: number;
	percent: number | null;
	/** Bytes por segundo entre los dos últimos avisos; null en la primera muestra. */
	speed: number | null;
	/** Cuándo llegó el último aviso (ms). */
	at: number;
};

export function formatMB(bytes: number): string {
	return (bytes / (1024 * 1024)).toFixed(1);
}

/**
 * Aplica un aviso a la lista. Si la descarga terminó de verdad, la devuelve en
 * `finished` (para el aviso "Descarga terminada"). Un `done` con 0 bytes es una
 * descarga cancelada, y una copia nunca avisa: solo salen de la lista.
 */
export function applyTransfer(
	list: Transfer[],
	update: TransferUpdate,
	now: number
): { list: Transfer[]; finished: Transfer | null } {
	const previous = list.find((item) => item.id === update.id);
	if (update.done) {
		const finished: Transfer | null =
			update.kind === "download" && update.bytes > 0
				? { id: update.id, kind: update.kind, name: update.name, bytes: update.bytes, percent: null, speed: null, at: now }
				: null;
		return { list: list.filter((item) => item.id !== update.id), finished };
	}
	const elapsed = previous ? (now - previous.at) / 1000 : 0;
	const speed = previous && elapsed > 0 ? Math.max(0, (update.bytes - previous.bytes) / elapsed) : null;
	const next: Transfer = {
		id: update.id,
		kind: update.kind,
		name: update.name,
		bytes: update.bytes,
		percent: update.percent,
		speed,
		at: now
	};
	return {
		list: previous ? list.map((item) => (item.id === update.id ? next : item)) : [...list, next],
		finished: null
	};
}
