import { plain } from "./search/math";

export const CLIPBOARD_MAX_ENTRIES = 20;
export const CLIPBOARD_ENTRY_MAX = 2000;

/** One copied text. `at` is Unix ms, or 0 when it was saved before times were kept. */
export interface ClipEntry {
	text: string;
	at: number;
}

export type ClipKind = "link" | "email" | "color" | "code" | "text";

/** Longer than the limit, counted in characters (an emoji is one, like in the backend). */
function tooLong(text: string): boolean {
	return text.length > CLIPBOARD_ENTRY_MAX && [...text].length > CLIPBOARD_ENTRY_MAX;
}

/** Newest first. A repeated text moves to the top; blank and too long texts are ignored. */
export function pushEntry(
	list: ClipEntry[],
	text: string,
	now = Date.now(),
	max = CLIPBOARD_MAX_ENTRIES
): ClipEntry[] {
	if (text.trim() === "" || tooLong(text)) return list;
	return [{ text, at: now }, ...list.filter((item) => item.text !== text)].slice(0, max);
}

export function removeEntry(list: ClipEntry[], text: string): ClipEntry[] {
	return list.filter((item) => item.text !== text);
}

/** Puts back what `before` had, under anything copied since. */
export function restoreEntries(list: ClipEntry[], before: ClipEntry[]): ClipEntry[] {
	const since = list.filter((item) => !before.includes(item));
	const old = before.filter((item) => !since.some(({ text }) => text === item.text));
	return [...since, ...old].slice(0, CLIPBOARD_MAX_ENTRIES);
}

/** Entries with every word of the query, in any order and without minding accents. */
export function searchEntries(list: ClipEntry[], query: string): ClipEntry[] {
	const words = plain(query).split(/\s+/).filter(Boolean);
	if (words.length === 0) return list;
	return list.filter((item) => {
		const text = plain(item.text);
		return words.every((word) => text.includes(word));
	});
}

// Ends in ; or a brace, has an arrow or a tag, or starts like a declaration.
const CODE =
	/[{};]\s*$|=>|<\/?[a-z][^<>]*>|^\s*(?:const|let|var|function|def|class|import|export)\b.*[({='"]/m;

/** What a copied text looks like, so its row can show it. */
export function clipKind(text: string): ClipKind {
	const value = text.trim();
	if (/^(https?:\/\/|www\.)\S+$/i.test(value)) return "link";
	if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) return "email";
	if (/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value)) return "color";
	if (/^(?:rgb|hsl)a?\([\d\s.,%/]+\)$/i.test(value)) return "color";
	return CODE.test(value) ? "code" : "text";
}

/** Reads a saved history (newest first). Accepts the old list of plain texts too. */
export function parseHistory(raw: string | null): ClipEntry[] {
	if (!raw) return [];
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) return [];
		const out: ClipEntry[] = [];
		for (const item of parsed) {
			const text = typeof item === "string" ? item : item?.text;
			const at = typeof item === "string" ? 0 : item?.at;
			if (typeof text !== "string" || text.trim() === "" || tooLong(text)) continue;
			if (out.some((entry) => entry.text === text)) continue;
			out.push({ text, at: typeof at === "number" && Number.isFinite(at) ? at : 0 });
		}
		return out.slice(0, CLIPBOARD_MAX_ENTRIES);
	} catch {
		return [];
	}
}

/** The history as the encrypted file keeps it: one text per entry, with its time inside. */
export function packHistory(list: ClipEntry[]): string[] {
	return list.map(({ text, at }) => JSON.stringify({ text, at }));
}

/** What the encrypted file had, and under it what an older Bloom kept in plain sight. */
export function unpackHistory(saved: string[], old: string | null): ClipEntry[] {
	const entries = parseHistory(`[${saved.join()}]`);
	return restoreEntries(entries, parseHistory(old));
}
