import { createHash } from "node:crypto";

/** For each translated key, a print of the English it was made from and of the translation. */
export type Sources = Record<string, string>;

const print = (text: unknown) => createHash("sha1").update(String(text)).digest("hex").slice(0, 8);

/** The forms that only the other language has are made from the English "other". */
const englishFor = (english: Map<string, unknown>, key: string) =>
	english.get(key) ?? english.get(key.replace(/_(zero|one|two|few|many)$/, "_other"));

/**
 * Which translations still say what the English said before. A translation that
 * is new or was touched counts as made from the English of now.
 */
export function outdated(
	english: Map<string, unknown>,
	translated: Map<string, unknown>,
	before: Sources
): { sources: Sources; keys: string[] } {
	const sources: Sources = {};
	const keys: string[] = [];
	for (const [key, text] of translated) {
		const from = print(englishFor(english, key));
		const to = print(text);
		const [oldFrom, oldTo] = (before[key] ?? "").split(" ");
		if (oldTo === to && oldFrom !== from) {
			keys.push(key);
			sources[key] = before[key];
		} else sources[key] = `${from} ${to}`;
	}
	return { sources, keys };
}
