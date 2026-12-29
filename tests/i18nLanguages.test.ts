import { afterAll, describe, expect, test } from "bun:test";
import { flatten, validateCatalog, type Catalog } from "../src/i18n/catalog";
import en from "../src/i18n/locales/en.json";
import { LOCALES, resolveLanguage, switchLocale, translator } from "../src/i18n/runtime";
import { readDraft } from "../src/reminders";
import { calculate } from "../src/search/math";
import { parseTimer } from "../src/search/time";

const LANGUAGES = ["pt-BR", "pt-PT", "zh-CN", "ru", "de", "fr", "ja", "pl", "it"] as const;
const english = flatten(en);
// Other names of each setting, for its search: a language may leave them out.
const required = [...english.keys()].filter(
	(key) => !/^(?:settings(?:5b)?|platform6b)\.words\./.test(key)
);

afterAll(() => switchLocale("en"));

for (const code of LANGUAGES)
	describe(code, async () => {
		const catalog = (await import(`../src/i18n/locales/${code}.json`)).default as Catalog;
		const messages = flatten(catalog);

		test("is offered, and read when asked for", async () => {
			expect(LOCALES.map((locale) => locale.code)).toContain(code);
			expect(await switchLocale(code)).toBe(true);
			expect(translator.t("common.cancel")).toBe(messages.get("common.cancel") as string);
		});

		test("is valid and whole", () => {
			expect(validateCatalog(en, catalog, code)).toEqual([]);
			expect(required.filter((key) => !messages.has(key))).toEqual([]);
		});

		test("has every plural form of its grammar", () => {
			const forms = new Intl.PluralRules(code)
				.resolvedOptions()
				// "many" of the Romance languages is only for millions.
				.pluralCategories.filter((form) => form !== "many" || code === "ru" || code === "pl");
			const groups = required.filter((key) => key.endsWith("_other"));
			const missing = groups.flatMap((key) =>
				forms.map((form) => key.replace(/other$/, form)).filter((name) => !messages.has(name))
			);
			expect(missing).toEqual([]);
		});

		test("its examples are understood by Search and the reminders", async () => {
			await switchLocale(code);
			const { t } = translator;
			const now = new Date(2026, 11, 28, 10);
			expect(calculate(t("notch.search.suggestions.sum"), code)).toBe(30);
			expect(parseTimer(t("notch.search.suggestions.timer"))).toBe(600);
			for (const key of [
				"notch.search.exampleTime",
				"notch.search.exampleReminder",
				"notch.reminders.example",
				"settings.news.demo.reminder"
			])
				expect([key, readDraft(t(key), now).at]).not.toEqual([key, null]);
		});
	});

test("the codes of Windows find their language", () => {
	for (const [tag, code] of [
		["de-AT", "de"],
		["ja-JP", "ja"],
		["pl-PL", "pl"],
		["zh", "zh-CN"],
		["zh_CN", "zh-CN"],
		["zh-Hans", "zh-CN"],
		["zh-Hans-CN", "zh-CN"],
		["zh-SG", "zh-CN"],
		// Traditional Chinese is another script.
		["zh-TW", "en"],
		["zh-Hant-HK", "en"]
	])
		expect([tag, resolveLanguage(tag)]).toEqual([tag, code]);
});
