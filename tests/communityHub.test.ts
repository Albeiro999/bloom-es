import { describe, expect, test } from "bun:test";
import en from "../src/i18n/locales/en.json";
import es from "../src/i18n/locales/es.json";
import { validateRecipe } from "../src/lookEngine";
import { addProfileRaw, parseProfiles } from "../src/profiles";
import {
	HUB_ITEMS,
	HUB_KINDS,
	HUB_PROFILE_KEYS,
	hubProblem,
	scriptSource,
	type HubItem,
	type HubOf
} from "../src/settings/CommunityHub.catalog";

const texts = [en, es].map((locale) => locale.platform6b.hub.items);
const named = (item: HubItem, i: number) => texts[i][item.id as keyof (typeof texts)[number]];

test("nothing in the gallery breaks its rules", () => {
	for (const item of HUB_ITEMS) expect([item.id, hubProblem(item)]).toEqual([item.id, null]);
	expect(new Set(HUB_ITEMS.map(({ id }) => id)).size).toBe(HUB_ITEMS.length);
	expect(new Set(HUB_ITEMS.map(({ kind }) => kind))).toEqual(new Set(HUB_KINDS));
});

test("each one has its author, its license and its texts, and no text is left over", () => {
	for (const item of HUB_ITEMS) {
		expect(item.author && item.license).toBeTruthy();
		for (const i of [0, 1]) expect(named(item, i)?.name && named(item, i).text).toBeTruthy();
	}
	const ids = HUB_ITEMS.map(({ id }) => id).sort();
	for (const items of texts) expect(Object.keys(items).sort()).toEqual(ids);
});

test("a look can be kept with its name in any language", () => {
	for (const item of HUB_ITEMS) {
		if (item.kind !== "look") continue;
		for (const i of [0, 1]) {
			const found = validateRecipe({ ...item.recipe, name: named(item, i).name });
			expect(found.ok).toBe(true);
		}
	}
});

describe("a profile", () => {
	const { author, license } = HUB_ITEMS[0];
	const profile = (settings: Record<string, string>): HubItem => ({
		...{ id: "x", author, license, kind: "profile" },
		settings
	});

	test("changes how Bloom looks and behaves, and nothing else", () => {
		expect(HUB_PROFILE_KEYS.has("bloom-dock-mode")).toBe(true);
		for (const key of [
			"bloom-scripts-enabled",
			"bloom-open-api-enabled",
			"bloom-search-translate-url",
			"bloom-desktop-widgets",
			"bloom-agent-interactive",
			"bloom-live-obs",
			"bloom-privacy-indicator",
			"bloom-privacy-ignored",
			"bloom-dock-monitor-ids",
			"bloom-language",
			"bloom-unknown"
		]) {
			expect(hubProblem(profile({ [key]: "true" }))).toBe(key);
		}
	});

	test("is read back as it was added", () => {
		for (const item of HUB_ITEMS) {
			if (item.kind !== "profile") continue;
			const one = { id: `hub-${item.id}`, name: "x", settings: item.settings };
			const raw = addProfileRaw("[]", { ...one, pinned_apps: null, rules: [] });
			expect(parseProfiles(raw)).toMatchObject([one]);
		}
	});
});

describe("a script", () => {
	const own = HUB_ITEMS.filter((item): item is HubOf<"script"> => item.kind === "script");
	const script = (source: string, filename = "x.ps1"): HubItem => ({ ...own[0], source, filename });

	test("is refused when it hides something, brings code from elsewhere or has another name", () => {
		for (const source of [
			"iex $x",
			"Invoke-WebRequest x",
			"$x = 'http://example.com'",
			"[Convert]::FromBase64String($x)",
			"Remove-Item C:\\x",
			"echo a\u202eb",
			"echo a\u200bb",
			"echo a\rb"
		]) {
			expect(hubProblem(script(source))).not.toBeNull();
		}
		for (const name of ["../x.ps1", "x.exe", "x.ps1.bat", "C:\\x.ps1", "X y.ps1"]) {
			expect(hubProblem(script("echo a", name))).toBe("filename");
		}
		expect(hubProblem(script("echo a"))).toBeNull();
	});

	test("its header is within the first lines, with its name in the language of Bloom", () => {
		for (const item of own) {
			const name = named(item, 1).name;
			const source = scriptSource(item, name);
			expect(source).not.toContain("{{");
			const head = source.split("\n").slice(0, 20);
			expect(head[0]).toBe(`# @bloom.title ${name}`);
			expect(head.some((line) => /^# @bloom\.mode (?:silent|toast|clipboard)$/.test(line))).toBe(
				true
			);
			// With an argument, it says what it is.
			if (/param\(/.test(source)) expect(head.join("\n")).toContain("@bloom.arg1 ");
		}
	});
});
