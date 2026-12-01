export const CLIPBOARD_MAX_ENTRIES = 20;
export const CLIPBOARD_ENTRY_MAX = 2000;

function clampEntry(text: string): string {
	const clamped = text.slice(0, CLIPBOARD_ENTRY_MAX);
	const last = clamped.charCodeAt(clamped.length - 1);
	// Don't leave half of a surrogate pair at the cut.
	return last >= 0xd800 && last <= 0xdbff ? clamped.slice(0, -1) : clamped;
}

/** Newest first. A repeated text moves to the top; blank texts are ignored. */
export function pushEntry(list: string[], text: string, max = CLIPBOARD_MAX_ENTRIES): string[] {
	if (text.trim() === "") return list;
	const entry = clampEntry(text);
	return [entry, ...list.filter((item) => item !== entry)].slice(0, max);
}

/** Reads a saved history (newest first); anything unexpected becomes an empty list. */
export function parseHistory(raw: string | null): string[] {
	if (!raw) return [];
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) return [];
		const out: string[] = [];
		for (const item of parsed) {
			if (typeof item !== "string" || item.trim() === "") continue;
			const entry = clampEntry(item);
			if (!out.includes(entry)) out.push(entry);
		}
		return out.slice(0, CLIPBOARD_MAX_ENTRIES);
	} catch {
		return [];
	}
}
