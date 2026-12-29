import { useTranslation as useReactTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { translator, resolveLanguage, switchLocale, type LocaleCode } from "./runtime";
import { loadRegion, systemRegion } from "../regional";
export { LOCALES, resolveLanguage, normalizeLanguageSetting } from "./runtime";
export type { LocaleCode, LanguageSetting } from "./runtime";

export const t = translator.t;
export const tCount = translator.tCount;
export const getLocale = translator.getLocale;

/** The languages written from right to left, by their code without the region. */
export const RTL_LOCALES = new Set(["ar", "he", "fa", "ur"]);
export const isRtlLocale = (locale: string) =>
	RTL_LOCALES.has(locale.toLowerCase().split(/[-_]/)[0]);
/** Which way reading goes on, along x: 1 to the right, -1 to the left. Of the language and
 * not of the page, which hears of a change after what is drawn with it. */
export const flow = (): 1 | -1 => (isRtlLocale(getLocale()) ? -1 : 1);

/** For dates and numbers: the PC's own tag ("en-GB", "es-BO") when it is of the language shown. */
export function getFormatLocale(): string {
	const locale = getLocale();
	try {
		const tag = new Intl.Locale(systemRegion()?.locale_tag ?? "");
		if (tag.language === locale.split("-")[0]) return tag.toString();
	} catch {
		/* no tag, or not a valid one */
	}
	return locale;
}

export async function setLocale(locale: LocaleCode) {
	if (!(await switchLocale(locale))) return;
	if (typeof document !== "undefined") {
		document.documentElement.lang = locale;
		document.documentElement.dir = isRtlLocale(locale) ? "rtl" : "ltr";
	}
	if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
		void invoke("set_tray_language", { locale }).catch((error) =>
			console.warn("Could not update tray language:", error)
		);
	}
}

/**
 * Apply the startup mirror; backend settings remain authoritative. To be awaited
 * before drawing, or the window shows English first.
 */
export async function initI18n() {
	let setting: string | null = null;
	try {
		setting = localStorage.getItem("bloom-language");
	} catch {
		/* storage unavailable */
	}
	// The region's formats are wanted for the first drawing, but never worth waiting for.
	const region = Promise.race([loadRegion(), new Promise((done) => setTimeout(done, 150))]);
	await Promise.all([setLocale(resolveLanguage(setting)), region]);
}

/** Subscribe even in memoized components; catalogs are read before the language changes. */
export function useTranslation() {
	useReactTranslation("translation", { i18n: translator.instance, useSuspense: false });
	return { t, tCount, locale: getLocale(), setLocale };
}
