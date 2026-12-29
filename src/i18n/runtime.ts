import en from "./locales/en.json";
import { createTranslator } from "./engine";

export const LOCALES = [
	{ code: "en", nativeName: "English" },
	{ code: "it", nativeName: "Italiano" },
	{ code: "ru", nativeName: "Русский" },
	{ code: "fr", nativeName: "Français" },
	{ code: "es", nativeName: "Español" },
	{ code: "pt-BR", nativeName: "Português (Brasil)" },
	{ code: "pt-PT", nativeName: "Português (Portugal)" },
	{ code: "de", nativeName: "Deutsch" },
	{ code: "pl", nativeName: "Polski" },
	{ code: "ja", nativeName: "日本語" },
	{ code: "zh-CN", nativeName: "简体中文" }
] as const;
export type LocaleCode = (typeof LOCALES)[number]["code"];
export type LanguageSetting = "system" | LocaleCode;

export const translator = createTranslator(en, {});

/** Each one is a file of its own: a window reads English and the language in use. */
const CATALOGS: Record<Exclude<LocaleCode, "en">, () => Promise<{ default: unknown }>> = {
	it: () => import("./locales/it.json"),
	ru: () => import("./locales/ru.json"),
	fr: () => import("./locales/fr.json"),
	es: () => import("./locales/es.json"),
	"pt-BR": () => import("./locales/pt-BR.json"),
	"pt-PT": () => import("./locales/pt-PT.json"),
	de: () => import("./locales/de.json"),
	pl: () => import("./locales/pl.json"),
	ja: () => import("./locales/ja.json"),
	"zh-CN": () => import("./locales/zh-CN.json")
};

let wanted: LocaleCode = "en";

/** Changes the language, at once if it was read before. False if another one was asked for since. */
export async function switchLocale(locale: LocaleCode): Promise<boolean> {
	wanted = locale;
	if (locale !== "en" && !translator.has(locale)) {
		try {
			translator.add(locale, (await CATALOGS[locale]()).default);
		} catch (error) {
			// Its messages show in English.
			console.error(`Could not load the language ${locale}:`, error);
		}
		if (wanted !== locale) return false;
	}
	translator.setLocale(locale);
	return true;
}

function matchLocale(language: string): LocaleCode | undefined {
	const normalized = language.trim().replace(/_/g, "-").toLowerCase();
	// Simplified only: "zh-TW" and "zh-Hant" are read in another script.
	if (/^zh(-hans(-\w+)?|-sg)?$/.test(normalized)) return "zh-CN";
	return (
		LOCALES.find((locale) => locale.code.toLowerCase() === normalized)?.code ??
		LOCALES.find((locale) => locale.code.toLowerCase() === normalized.split("-")[0])?.code
	);
}

export function normalizeLanguageSetting(value: unknown): LanguageSetting {
	if (value == null || value === "" || value === "system") return "system";
	return typeof value === "string" ? (matchLocale(value) ?? "en") : "en";
}

export function resolveLanguage(
	setting: string | null | undefined,
	languages: readonly string[] = typeof navigator === "undefined" ? [] : navigator.languages
): LocaleCode {
	if (setting && setting !== "system") return matchLocale(setting) ?? "en";
	for (const language of languages) {
		const match = matchLocale(language);
		if (match) return match;
	}
	return "en";
}
