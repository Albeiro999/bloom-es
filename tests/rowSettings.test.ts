import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { ONBOARDING_DEFAULTS } from "../src/onboardingState";
import {
	changedFrom,
	defaultOf,
	ESSENTIAL,
	ROW_SETTINGS,
	settingsOfTab,
	switchOf
} from "../src/settings/rowSettings";
import { SETTINGS_INDEX } from "../src/settings/settingsIndex";

const known = new Set(SETTINGS_INDEX.map(({ tab, previewId }) => `${tab}:${previewId}`));
/** Rows the search does not take to: they show only with more than one display. */
const DISPLAYS = [
	"notch:notch-displays",
	"notch:media-all-displays",
	"dock:dock-displays",
	"dock:per-monitor-apps"
];

describe("what each row changes", () => {
	test("every row is one of Settings, and every setting has a default", () => {
		for (const [id, keys] of Object.entries(ROW_SETTINGS)) {
			expect(known.has(id) || DISPLAYS.includes(id) ? "" : id).toBe("");
			for (const key of keys) expect([key, defaultOf(key)]).toEqual([key, expect.any(String)]);
		}
		for (const id of ESSENTIAL) expect(known.has(id) ? "" : id).toBe("");
	});

	test("the defaults are the ones useSettings goes back to", () => {
		const code = readFileSync(new URL("../src/settings/useSettings.ts", import.meta.url), "utf8");
		const literal =
			/"(bloom-[\w-]+)":\s*\{\s*set:[^{}]*?defaultValue:\s*("[^"]*"|true|false|[\d.]+)\s*\}/g;
		let compared = 0;
		for (const [, key, value] of code.matchAll(literal)) {
			const own = defaultOf(key);
			// The clock and the week start as in the PC.
			if (own === null || /time-format|monday-first|temp-unit/.test(key)) continue;
			expect([key, own]).toEqual([key, String(JSON.parse(value))]);
			compared++;
		}
		expect(compared).toBeGreaterThan(50);
	});

	test("the welcome starts from the same ones", () => {
		for (const [key, value] of Object.entries(ONBOARDING_DEFAULTS)) {
			expect([key, defaultOf(key)]).toEqual([key, value]);
		}
	});

	test("only a row with one setting, on or off, has a switch in the search", () => {
		expect(switchOf("dock:dock-lens")).toBe("bloom-dock-lens");
		expect(switchOf("dock:behavior")).toBeNull();
		expect(switchOf("notch:notices")).toBeNull();
		expect(switchOf("about:about-check")).toBeNull();
	});
});

describe("going back to the defaults", () => {
	const saved = (values: Record<string, string>) => (key: string) => values[key] ?? null;

	test("only what is away from its default changes", () => {
		const keys = settingsOfTab("appearance");
		expect(changedFrom(keys, saved({}))).toEqual({});
		// The same number written another way.
		expect(changedFrom(keys, saved({ "bloom-theme-opacity": "0.80" }))).toEqual({});
		expect(changedFrom(keys, saved({ "bloom-theme-mode": "light", "bloom-scale": "1.2" }))).toEqual(
			{ "bloom-theme-mode": "dark", "bloom-scale": "1" }
		);
	});

	test("an address that was written goes back to empty", () => {
		const url = saved({ "bloom-search-url": "https://a.com/?q=%s" });
		expect(changedFrom(["bloom-search-url"], url)).toEqual({ "bloom-search-url": "" });
		expect(changedFrom(["bloom-search-url"], saved({ "bloom-search-url": "0" }))).toEqual({
			"bloom-search-url": ""
		});
	});

	test("each tab only touches its own", () => {
		expect(
			settingsOfTab("overlays").every((key) => /volume|brightness|overlay|hud/.test(key))
		).toBe(true);
		expect(settingsOfTab("about")).toEqual([]);
	});
});
