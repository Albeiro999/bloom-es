// Emoji, kaomoji and symbols: ":fuego", ":arrow", ":shrug". Their list is loaded
// the first time ":" is typed, never when Bloom starts.
import { plain } from "./math";
import { keywordScore, match } from "./rank";

export interface Emoji {
	/** What is pasted, without a skin tone. */
	char: string;
	en: string;
	es: string;
	/** Everything it is found by. */
	words: string;
	/** Whether it takes a skin tone. */
	tones: boolean;
}

/** 0: none, the yellow of always; 1 to 5: from light to dark. */
export const TONE_KEY = "bloom-search-emoji-tone";
// Only of this PC: without the prefix of the settings.
export const RECENT_KEY = "bloom_emoji_recent";
const RECENT_MAX = 24;
/** Enough for ":arrow" to reach the plain symbols, which go after the emoji. */
export const EMOJI_LIMIT = 60;
/** Before anything is searched or used. */
const COMMON = ["😂", "❤️", "👍", "🙏", "🔥", "🎉", "😊", "✅"];

export const parseTone = (raw: string | null) => (/^[1-5]$/.test(raw ?? "") ? Number(raw) : 0);

/** What follows ":", or null when the text does not ask for one. ":)" and "::1" do not. */
export const emojiQuery = (query: string) =>
	/^:([\p{L}\p{N}\s+-]*)$/u.exec(query)?.[1].trim() ?? null;

export function readEmoji(block: string): Emoji[] {
	return block
		.split("\n")
		.filter((line) => line.trim())
		.map((line) => {
			const [char, en, es] = line.trim().split("|");
			const tones = char.length > 1 && char.endsWith("+");
			return {
				char: tones ? char.slice(0, -1) : char,
				en: en.split(",")[0],
				es: es.split(",")[0],
				words: `${en} ${es}`,
				tones
			};
		});
}

/** The flag of each country, named by the system in both languages. */
function flags(): Emoji[] {
	const [en, es] = ["en", "es"].map(
		(locale) => new Intl.DisplayNames(locale, { type: "region", fallback: "none" })
	);
	const letters = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
	return letters.flatMap((a) =>
		letters.flatMap((b) => {
			const code = a + b;
			// Not countries: groups of them, tests, and old codes named as the new one.
			if (/^(?:EZ|UN|XA|XB|ZZ|QO)$/.test(code)) return [];
			if (Intl.getCanonicalLocales(`und-${code}`)[0] !== `und-${code}`) return [];
			const [name, nombre] = [en.of(code), es.of(code)];
			if (!name || !nombre) return [];
			const char = [...code]
				.map((letter) => String.fromCodePoint(0x1f1a5 + letter.charCodeAt(0)))
				.join("");
			const words = `${name} ${nombre} flag bandera ${code}`;
			return [{ char, en: name, es: nombre, words, tones: false }];
		})
	);
}

let loading: Promise<Emoji[]> | null = null;
export function loadEmoji(): Promise<Emoji[]> {
	loading ??= import("./emojiData").then(({ EMOJI, SYMBOLS, KAOMOJI }) => [
		...readEmoji(EMOJI),
		...readEmoji(SYMBOLS),
		...readEmoji(KAOMOJI),
		...flags()
	]);
	loading.catch(() => (loading = null));
	return loading;
}

/** The same one with a skin tone: it goes right after the first person or hand. */
export function withTone({ char, tones }: Emoji, tone: number): string {
	if (!tones || !tone) return char;
	const [first, ...rest] = [...char];
	if (rest[0] === "\ufe0f") rest.shift();
	return first + String.fromCodePoint(0x1f3fa + tone) + rest.join("");
}

export function findEmoji(list: Emoji[], query: string, recent: string[]): Emoji[] {
	const byChar = (chars: string[]) =>
		chars.flatMap((char) => list.find((emoji) => emoji.char === char) ?? []);
	const text = plain(query).trim();
	if (!text) return byChar([...new Set([...recent, ...COMMON])]).slice(0, EMOJI_LIMIT);
	return list
		.map((emoji) => {
			const named = Math.max(match(text, emoji.en).score, match(text, emoji.es).score);
			// Only whole words or their start: initials and loose letters are noise here.
			const score = named >= 0.75 ? named : keywordScore(text, emoji.words);
			return { emoji, score: score && score + (recent.includes(emoji.char) ? 0.15 : 0) };
		})
		.filter(({ score }) => score > 0)
		.sort((a, b) => b.score - a.score)
		.slice(0, EMOJI_LIMIT)
		.map(({ emoji }) => emoji);
}

export function readRecent(): string[] {
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
		return Array.isArray(saved) ? saved.filter((char) => typeof char === "string") : [];
	} catch {
		return [];
	}
}

export const addRecent = (recent: string[], char: string) =>
	[char, ...recent.filter((other) => other !== char)].slice(0, RECENT_MAX);
