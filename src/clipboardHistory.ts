export const CLIPBOARD_MAX_ENTRIES = 20;
export const CLIPBOARD_ENTRY_MAX = 2000;

/** Longer than the limit, counted in characters (an emoji is one, like in the backend). */
function tooLong(text: string): boolean {
	return text.length > CLIPBOARD_ENTRY_MAX && [...text].length > CLIPBOARD_ENTRY_MAX;
}

/** Newest first. A repeated text moves to the top; blank and too long texts are ignored. */
export function pushEntry(list: string[], text: string, max = CLIPBOARD_MAX_ENTRIES): string[] {
	if (text.trim() === "" || tooLong(text)) return list;
	return [text, ...list.filter((item) => item !== text)].slice(0, max);
}

/** Reads a saved history (newest first); anything unexpected becomes an empty list. */
export function parseHistory(raw: string | null): string[] {
	if (!raw) return [];
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) return [];
		const out: string[] = [];
		for (const item of parsed) {
			if (typeof item !== "string" || item.trim() === "" || tooLong(item)) continue;
			if (!out.includes(item)) out.push(item);
		}
		return out.slice(0, CLIPBOARD_MAX_ENTRIES);
	} catch {
		return [];
	}
}
