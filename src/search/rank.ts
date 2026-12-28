// Orders search results: how well the text matches, plus a small push for what
// is opened often. Accents and capitals never matter.
import { plain } from "./math";

/** A stretch of the label, end not included. */
export type Range = [start: number, end: number];

export interface Match {
	/** 0 = no match, 1 = the same text. */
	score: number;
	/** The letters of the label that match, to light them up. */
	ranges: Range[];
}

/** Written without spaces between words: any part of it can be the start of one. */
const UNSPACED = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7a3]/;

const NONE: Match = { score: 0, ranges: [] };

export function match(query: string, label: string): Match {
	const q = plain(query).trim();
	const text = plain(label);
	if (!q || !text.trim()) return NONE;
	const hit = (score: number, ...ranges: Range[]): Match => ({ score, ranges });
	const span = (at: number, length: number): Range => [at, at + length];

	if (text.startsWith(q)) return hit(text.trim() === q ? 1 : 0.9, span(0, q.length));
	const starts = Array.from(text.matchAll(/[\p{L}\p{N}]+/gu), (word) => word.index);
	const wordAt = (part: string) => starts.find((at) => text.startsWith(part, at)) ?? -1;

	let word = wordAt(q);
	if (word === -1) word = text.indexOf(` ${q}`) + 1 || -1;
	if (word !== -1) return hit(0.8, span(word, q.length));

	const parts = q.split(/\s+/);
	if (parts.length > 1) {
		const found = parts.map((part) => span(wordAt(part), part.length));
		if (found.every(([at]) => at !== -1)) {
			// Two of them can start the same word: "centro c" lights "Centro" once.
			const lit: Range[] = [];
			for (const range of found.sort((a, b) => a[0] - b[0] || b[1] - a[1]))
				if (range[0] >= (lit[lit.length - 1]?.[1] ?? 0)) lit.push(range);
			return hit(0.75, ...lit);
		}
	}
	if (q.length > 1 || UNSPACED.test(q)) {
		const initials = starts.map((at) => text[at]).join("");
		if (initials.startsWith(q)) {
			return hit(0.7, ...starts.slice(0, q.length).map((at) => span(at, 1)));
		}
		const inside = text.indexOf(q);
		if (inside !== -1) return hit(0.6, span(inside, q.length));
	}
	// Letters in order, starting at a word: "dscrd" → Discord.
	const first = q.length > 2 ? starts.find((at) => text[at] === q[0]) : undefined;
	if (first === undefined) return NONE;
	const loose: Range[] = [];
	let at = first;
	for (const letter of q.replace(/\s/g, "")) {
		at = text.indexOf(letter, at);
		if (at === -1) return NONE;
		const last = loose[loose.length - 1];
		if (last?.[1] === at) last[1] += letter.length;
		else loose.push(span(at, letter.length));
		at += letter.length;
	}
	return hit(0.3, ...loose);
}

export const matchScore = (query: string, label: string) => match(query, label).score;

/** For text found by its other words: everything typed must start one of them.
 * Always less than words of the label itself. */
export function keywordScore(query: string, words: string): number {
	const known = plain(words).split(/[^\p{L}\p{N}]+/u);
	const parts = plain(query).trim().split(/\s+/);
	if (
		!parts[0] ||
		!parts.every((part) =>
			known.some((word) => (UNSPACED.test(part) ? word.includes(part) : word.startsWith(part)))
		)
	)
		return 0;
	return parts.every((part) => known.includes(part)) ? 0.74 : 0.66;
}

/** Times each result was opened, and when last: id → [count, ms]. */
export type SearchHistory = Record<string, [number, number]>;

const HALF_LIFE_MS = 14 * 86_400_000;
const HISTORY_LIMIT = 200;

/** 0 to 0.2: enough to win a tie, never enough to beat a better match by much. */
export function habit(history: SearchHistory, id: string, now: number): number {
	const entry = history[id];
	if (!entry) return 0;
	const weight = entry[0] * 0.5 ** ((now - entry[1]) / HALF_LIFE_MS);
	return Math.min(0.2, 0.05 * Math.log2(1 + weight));
}

/** Adds one use; the least recent entries drop out past the limit. */
export function remember(history: SearchHistory, id: string, now = Date.now()): SearchHistory {
	const next: SearchHistory = { ...history, [id]: [(history[id]?.[0] ?? 0) + 1, now] };
	return Object.fromEntries(
		Object.entries(next)
			.sort((a, b) => b[1][1] - a[1][1])
			.slice(0, HISTORY_LIMIT)
	);
}
