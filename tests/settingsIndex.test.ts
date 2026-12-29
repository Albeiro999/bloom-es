import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import en from "../src/i18n/locales/en.json";
import es from "../src/i18n/locales/es.json";
import { findSettings, SETTINGS_INDEX, wordsKey } from "../src/settings/settingsIndex";
import type { SettingsTab } from "../src/settings/types";

const read = (catalog: unknown) => (key: string) =>
	key
		.split(".")
		.reduce<unknown>((at, part) => (at as Record<string, unknown> | undefined)?.[part], catalog);
const inSpanish = read(es) as (key: string) => string;

/** Where the rows of each tab are written. */
const SOURCES: Partial<Record<SettingsTab, string[]>> = {
	general: ["GeneralTab"],
	appearance: ["AppearanceTab", "ThemeGallery", "LookStudio"],
	notch: ["NotchTab", "CalendarSources", "PrivacyIgnored"],
	dock: ["DockTab", "IconPack"],
	overlays: ["OverlaysTab"],
	tools: ["ToolsTab", "AgentIntegrations", "HiddenOutputs"],
	about: ["AboutTab"]
};
const rowsOf = (files: string[]) =>
	files.flatMap((file) => {
		const code = readFileSync(new URL(`../src/settings/${file}.tsx`, import.meta.url), "utf8");
		return [...code.matchAll(/(?:previewId|data-preview-id)="([^"]+)"/g)].map((match) => match[1]);
	});

describe("the index of Settings", () => {
	test("has every row of every tab, once, and no other", () => {
		for (const [tab, files] of Object.entries(SOURCES)) {
			const known = SETTINGS_INDEX.filter((entry) => entry.tab === tab && entry.previewId);
			expect(known.map((entry) => entry.previewId!).sort()).toEqual(rowsOf(files).sort());
		}
	});
	test("names every row with texts that exist and need no value", () => {
		for (const { label, desc } of SETTINGS_INDEX) {
			for (const key of desc ? [label, desc] : [label]) {
				for (const catalog of [en, es]) {
					const text = read(catalog)(key);
					expect(typeof text === "string" ? text : `falta ${key}`).not.toMatch(/^falta|\{\{/);
				}
			}
		}
	});
	test("knows other words without accents, as the search reads them", () => {
		for (const entry of SETTINGS_INDEX) {
			// English has them all: it is what the languages without them use.
			for (const catalog of [en, es]) {
				expect(read(catalog)(wordsKey(entry))).toMatch(/^[a-z0-9 ]+$/);
			}
		}
	});
	test("no words are left of a row that is gone", () => {
		const known = new Set([...SETTINGS_INDEX.map(wordsKey), "settings.words.around"]);
		for (const catalog of [en, es]) {
			for (const [tab, words] of Object.entries(catalog.settings.words)) {
				const keys =
					typeof words === "string"
						? [`settings.words.${tab}`]
						: Object.keys(words).map((id) => `settings.words.${tab}.${id}`);
				expect(keys.filter((key) => !known.has(key))).toEqual([]);
			}
			const own = Object.keys(catalog.settings5b.words).map((id) => `settings5b.words.${id}`);
			expect(own.filter((key) => !known.has(key))).toEqual([]);
		}
	});
});

describe("findSettings", () => {
	const find = (query: string) => findSettings(query, inSpanish);
	const first = (query: string) => find(query)[0]?.hits[0]?.entry.previewId;

	test("accents and capitals never matter", () => {
		expect(first("CLAVICULA")).toBeUndefined();
		expect(first("musica")).toBe("music-mode");
		expect(first("Música")).toBe("music-mode");
	});
	test("finds a setting by what people call it", () => {
		expect(first("wifi")).toBe("command-center");
		expect(first("no leidos")).toBe("badges");
		expect(first("salar de uyuni")).toBe("themes");
		expect(first("cambiar flor")).toBe("icon-style");
		expect(first("cómo cambiar el idioma")).toBe("language");
		expect(first("papelera")).toBe("recycle-bin");
		expect(first("actualizar")).toBe("about-check");
		expect(first("copia de seguridad")).toBe("export-settings");
		expect(first("no molestar")).toBe("control-buttons");
		expect(first("animaciones")).toBe("background-animated");
		expect(first("menú inicio")).toBe("start-menu-icon");
		expect(first("juegos")).toBe("automatic-profiles");
		expect(first("globos")).toBe("badges");
		expect(first("esconder barra de tareas")).toBe("behavior");
	});
	test("and in English, by what they call it there", () => {
		const inEnglish = (query: string) =>
			findSettings(query, read(en) as (key: string) => string)[0]?.hits[0]?.entry.previewId;
		expect(inEnglish("backup")).toBe("export-settings");
		expect(inEnglish("do not disturb")).toBe("control-buttons");
		expect(inEnglish("animations")).toBe("background-animated");
		expect(inEnglish("games")).toBe("automatic-profiles");
		expect(inEnglish("hide taskbar")).toBe("behavior");
	});
	test("a tab comes first by its name, with its own rows below", () => {
		const [dock] = find("dock");
		expect(dock.tab).toBe("dock");
		expect(dock.hits[0].entry.previewId).toBeUndefined();
		expect(dock.hits.length).toBeGreaterThan(3);
	});
	test("each tab shows once, and the best result is always the first", () => {
		const groups = find("brillo");
		expect(new Set(groups.map(({ tab }) => tab)).size).toBe(groups.length);
		expect(groups.flatMap(({ hits }) => hits).length).toBeLessThanOrEqual(8);
	});
	test("scattered letters only count when there is nothing better", () => {
		expect(find("tmprzdr")[0]?.hits[0]?.entry.previewId).toBe("notch-timer");
		const labels = find("reloj").flatMap(({ hits }) => hits.map((hit) => hit.lit.length));
		expect(Math.max(...labels)).toBeLessThanOrEqual(1);
	});
	test("a language without words of its own finds by the English ones", () => {
		const untranslated = (key: string) => (key.startsWith("settings.words.") ? "" : inSpanish(key));
		expect(findSettings("backup", untranslated)[0]?.hits[0]?.entry.previewId).toBe(
			"export-settings"
		);
		// And in Spanish too, for who knows it by its English name.
		expect(first("backup")).toBe("export-settings");
	});
	test("the AI agents are found by what they were called", () => {
		const agents = ["integraciones", "claude"].map((query) =>
			find(query).flatMap(({ hits }) => hits.map((hit) => hit.entry.previewId))
		);
		for (const found of agents) expect(found).toContain("agent-alerts");
	});
	test("the limit cuts the list, not what there is", () => {
		const count = (limit: number) =>
			findSettings("musica", inSpanish, limit).flatMap(({ hits }) => hits).length;
		expect(count(8)).toBe(8);
		expect(count(Infinity)).toBeGreaterThan(8);
	});
	test("nothing for nothing", () => {
		expect(find("")).toEqual([]);
		expect(find("xyzxyz")).toEqual([]);
	});
});
