// Short words that open something with what follows: "yt gatos". Besides these, one's
// own from bloom-search-shortcuts: a list of { word, name, url }.
import { plain } from "./math";

export interface WebShortcut {
	word: string;
	name: string;
	/** An address, with %s where the words go; or a folder or file of the PC. */
	url: string;
}

export const SHORTCUTS_KEY = "bloom-search-shortcuts";

const BUILT_IN: readonly WebShortcut[] = [
	{ word: "yt", name: "YouTube", url: "https://www.youtube.com/results?search_query=%s" },
	{ word: "gh", name: "GitHub", url: "https://github.com/search?q=%s" },
	{ word: "w", name: "Wikipedia", url: "https://{lang}.wikipedia.org/w/index.php?search=%s" },
	{ word: "g", name: "Google", url: "https://www.google.com/search?q=%s" },
	{ word: "r", name: "Reddit", url: "https://www.reddit.com/search/?q=%s" }
];

const isWeb = (url: string) => /^https:\/\/[^\s/?#]+(?:[/?#]\S*)?$/i.test(url);
/** What Windows runs instead of showing. A shortcut can come in someone else's settings. */
const RUNS =
	/\.(?:exe|com|bat|cmd|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|hta|msi|msp|msc|scr|pif|cpl|lnk|url|reg|jar|appref-ms|application|settingcontent-ms|library-ms|search-ms)[\s.]*$/i;
/** On a disk of this PC. One of the network would sign in there with the user's account. */
const isLocal = (url: string) => /^[a-z]:\\[^:*?"<>|%{]*$/i.test(url) && !RUNS.test(url);

/** Only secure addresses, folders and documents: never a command. */
export function parseShortcuts(raw: string | null): WebShortcut[] {
	try {
		const saved: unknown = JSON.parse(raw ?? "[]");
		if (!Array.isArray(saved)) return [];
		return saved.filter(
			(item): item is WebShortcut =>
				typeof item?.word === "string" &&
				/^\S{1,20}$/.test(item.word) &&
				typeof item.name === "string" &&
				typeof item.url === "string" &&
				(isWeb(item.url) || isLocal(item.url))
		);
	} catch {
		return [];
	}
}

export interface ShortcutHit {
	shortcut: WebShortcut;
	/** What is searched; empty when it only opens. */
	words: string;
	target: string;
	web: boolean;
}

/** One's own go before the ones of Bloom. A word counts only followed by a space,
 * or alone when it needs nothing more: it never hides a program's name. */
export function findShortcut(
	query: string,
	own: WebShortcut[],
	locale: string
): ShortcutHit | null {
	const [, typed, rest = ""] = /^(\S+)(?:\s+(\S.*))?$/.exec(query.trim()) ?? [];
	if (!typed) return null;
	const takes = ({ url }: WebShortcut) => url.includes("%s");
	const shortcut = [...own, ...BUILT_IN].find(
		(item) => plain(item.word) === plain(typed) && takes(item) === (rest !== "")
	);
	if (!shortcut) return null;
	const target = shortcut.url
		.replace("{lang}", locale.split("-")[0])
		.split("%s")
		.join(encodeURIComponent(rest));
	return { shortcut, words: rest, target, web: isWeb(shortcut.url) };
}
