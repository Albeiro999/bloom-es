// Texts one writes often, pasted from the search: "sn firma". Nothing watches the
// keyboard: a snippet is only found by typing its name here. "sn firma = Saludos"
// saves it, and the same name again replaces it.
import { match } from "./rank";

export interface Snippet {
	name: string;
	/** With its placeholders: {date}, {time}, {clipboard}, {cursor} and {enter}. */
	text: string;
}

export const SNIPPETS_KEY = "bloom-search-snippets";
export const SNIPPET_MAX = 2000;
const NAME_MAX = 40;
const COUNT_MAX = 200;

export function parseSnippets(raw: string | null): Snippet[] {
	try {
		const saved: unknown = JSON.parse(raw ?? "[]");
		if (!Array.isArray(saved)) return [];
		return saved
			.filter(
				(item): item is Snippet =>
					typeof item?.name === "string" &&
					typeof item.text === "string" &&
					item.name.trim() !== "" &&
					item.text !== "" &&
					item.text.length <= SNIPPET_MAX
			)
			.map(({ name, text }) => ({ name: name.trim(), text }))
			.slice(0, COUNT_MAX);
	} catch {
		return [];
	}
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Adds it, or replaces the one of that name. The list as it was when there is no room. */
export function putSnippet(list: Snippet[], snippet: Snippet): Snippet[] {
	const at = list.findIndex(({ name }) => same(name, snippet.name));
	if (at !== -1) return list.map((old, i) => (i === at ? snippet : old));
	return list.length < COUNT_MAX ? [...list, snippet] : list;
}

export const dropSnippet = (list: Snippet[], name: string) =>
	list.filter((snippet) => !same(snippet.name, name));

/** What follows "sn ", or null when the text is something else. */
export const snippetQuery = (query: string) => /^sn\s+(\S.*)$/i.exec(query)?.[1] ?? null;

/** "firma = Saludos" → the snippet to save. */
export function draftSnippet(asked: string): Snippet | null {
	const [, name, text] = /^([^=]+?)\s*=\s*(\S.*)$/.exec(asked) ?? [];
	return name && name.length <= NAME_MAX && text.length <= SNIPPET_MAX ? { name, text } : null;
}

/** The text in the field that edits it: a line there cannot be broken. */
export const editSnippet = ({ name, text }: Snippet) =>
	`sn ${name} = ${text.replace(/\r?\n/g, "{enter}")}`;

/** Best first; everything typed is in the name, or in the text. */
export function findSnippets(list: Snippet[], query: string): Snippet[] {
	return list
		.map((snippet) => ({
			snippet,
			score: Math.max(
				match(query, snippet.name).score,
				// Far-fetched matches of a long text are only noise.
				match(query, snippet.text).score >= 0.6 ? 0.2 : 0
			)
		}))
		.filter(({ score }) => score > 0)
		.sort((a, b) => b.score - a.score)
		.map(({ snippet }) => snippet);
}

export const needsClipboard = (text: string) => /\{clipboard\}/i.test(text);

export interface Filled {
	text: string;
	/** Characters between the end and where the caret goes. */
	back: number;
}

/** The text to paste, with its placeholders filled in. */
export function fillSnippet(
	text: string,
	{
		now,
		locale,
		hour12,
		clipboard
	}: { now: Date; locale: string; hour12: boolean; clipboard: string }
): Filled {
	const values: Record<string, () => string> = {
		date: () => now.toLocaleDateString(locale),
		time: () => now.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit", hour12 }),
		clipboard: () => clipboard,
		enter: () => "\n"
	};
	const fill = (part: string) =>
		// In one pass: what the clipboard brings is never read as a placeholder.
		part.replace(/\{(date|time|clipboard|enter)\}/gi, (_, name: string) =>
			values[name.toLowerCase()]()
		);
	const [before, ...after] = text.split(/\{cursor\}/i).map(fill);
	const rest = after.join("");
	return { text: before + rest, back: [...rest].length };
}
