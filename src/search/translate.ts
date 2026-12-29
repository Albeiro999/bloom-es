// "tr en buenos días" (B-81). Off until a translator is chosen in Settings, and then only
// what is asked for with Enter goes out: never what is being typed. The backend makes the
// request: DeepL and Ollama do not answer to a web page, and the CSP lets no address in.
import { invoke } from "@tauri-apps/api/core";
import { plain } from "./math";

export const TRANSLATORS = ["off", "libretranslate", "deepl", "ollama"] as const;
export type Translator = (typeof TRANSLATORS)[number];

export const TRANSLATOR_KEY = "bloom-search-translate";
export const TRANSLATOR_URL_KEY = "bloom-search-translate-url";
// Without the prefix of the settings: it is neither saved in settings.json nor backed up.
export const TRANSLATOR_SECRET = "bloom_translate_key";

export const TRANSLATOR_NAMES: Record<Exclude<Translator, "off">, string> = {
	libretranslate: "LibreTranslate",
	deepl: "DeepL",
	ollama: "Ollama"
};
/** Where each one listens when it runs in this PC. DeepL has its own address. */
export const TRANSLATOR_URLS: Partial<Record<Translator, string>> = {
	libretranslate: "http://localhost:5000",
	ollama: "http://localhost:11434"
};

/** This PC or its network: the only places where a text may go without being encrypted. */
const NEARBY =
	/^(?:localhost|127(?:\.\d+){3}|\[::1\]|10(?:\.\d+){3}|192\.168(?:\.\d+){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d+){2}|[\w-]+(?:\.local)?)$/i;

export function isTranslatorUrl(text: string): boolean {
	try {
		const { protocol, hostname, username, password } = new URL(text);
		if (username || password) return false;
		return protocol === "https:" || (protocol === "http:" && NEARBY.test(hostname));
	} catch {
		return false;
	}
}

export interface TranslatorConfig {
	provider: Exclude<Translator, "off">;
	url: string;
	key: string;
	/** Whether it has what it needs to be asked. */
	ready: boolean;
}

/** The translator that was chosen; null when it is off. */
export function readTranslator(saved: (key: string) => string | null): TranslatorConfig | null {
	const provider = TRANSLATORS.find((one) => one === saved(TRANSLATOR_KEY)) ?? "off";
	if (provider === "off") return null;
	const key = saved(TRANSLATOR_SECRET)?.trim() ?? "";
	if (provider === "deepl") {
		// The keys of the free plan end so, and have their own address.
		const url = `https://api${key.endsWith(":fx") ? "-free" : ""}.deepl.com`;
		return { provider, url, key, ready: key !== "" };
	}
	const url = saved(TRANSLATOR_URL_KEY)?.trim() || TRANSLATOR_URLS[provider]!;
	return { provider, url, key, ready: isTranslatorUrl(url) };
}

/** What each language is called, besides its code. */
const LANGUAGES: Record<string, string> = Object.create(null);
for (const [code, names] of Object.entries({
	en: "ingles english",
	es: "espanol castellano spanish",
	pt: "portugues portuguese",
	fr: "frances french",
	de: "aleman german",
	it: "italiano italian",
	ca: "catalan",
	nl: "holandes neerlandes dutch",
	pl: "polaco polish",
	ru: "ruso russian",
	uk: "ucraniano ukrainian",
	tr: "turco turkish",
	ar: "arabe arabic",
	ja: "japones japanese",
	ko: "coreano korean",
	zh: "chino chinese",
	sv: "sueco swedish",
	el: "griego greek",
	cs: "checo czech",
	ro: "rumano romanian"
}))
	for (const name of [code, ...names.split(" ")]) LANGUAGES[name] = code;

export interface ToTranslate {
	/** Code of the language it goes to. */
	to: string;
	text: string;
}

/** "tr inglés buenos días". Null when it is not that, or the language is not known. */
export function translateQuery(query: string): ToTranslate | null {
	const [, name, text] = /^tr\s+(\p{L}+)\s+(\S.*)$/isu.exec(query.trim()) ?? [];
	const to = name && LANGUAGES[plain(name)];
	return to ? { to, text } : null;
}

export const languageName = (code: string, locale: string) =>
	new Intl.DisplayNames([locale], { type: "language" }).of(code) ?? code;

/** The ones DeepL wants with their variety. */
const DEEPL_CODES: Record<string, string> = { en: "EN-US", pt: "PT-BR", zh: "ZH-HANS" };

/** The language as each translator is told it: a model understands its name better. */
export const targetFor = (provider: TranslatorConfig["provider"], to: string) =>
	provider === "deepl"
		? (DEEPL_CODES[to] ?? to.toUpperCase())
		: provider === "ollama"
			? languageName(to, "en")
			: to;

export async function translate(
	{ to, text }: ToTranslate,
	{ provider, url, key, ready }: TranslatorConfig
): Promise<string> {
	if (!ready) throw new Error("the translator is not set up");
	const target = targetFor(provider, to);
	const result = await invoke<string>("translate_text", { provider, url, key, target, text });
	if (typeof result !== "string" || !result.trim()) throw new Error("no translation");
	return result.trim();
}
