import { beforeEach, describe, expect, test } from "bun:test";
import en from "../src/i18n/locales/en.json";
import es from "../src/i18n/locales/es.json";
import { applyLook, isActive, THEMES, type Look } from "../src/settings/themes";

const saved: string[] = [];
let failing = false;
let batches = true;
let writes = 0;
(globalThis as any).window = {
	__TAURI_INTERNALS__: {
		invoke: async (command: string, args: any) => {
			await Promise.resolve();
			if (failing) throw new Error("disk full");
			if (command === "save_settings_batch") {
				if (!batches) throw new Error("unknown command");
				writes++;
				for (const [key, value] of Object.entries(args.entries)) saved.push(`${key}=${value}`);
			} else saved.push(`${args.key}=${args.value}`);
		}
	}
};
beforeEach(() => void saved.splice(0));

const theme = (id: string) => THEMES.find((one) => one.id === id)!;
const FACTORY: Look = {
	mode: "dark",
	color: "#007aff",
	saturation: 0.5,
	brightness: 0.15,
	opacity: 0.8,
	blur: 20,
	animated: "off"
};

describe("THEMES", () => {
	test("each one has its line in both languages", () => {
		for (const { id } of THEMES)
			for (const { settings } of [en, es])
				expect(settings.themes).toHaveProperty(`${id}Mood`, expect.any(String));
	});
	test("Bloom is how the app comes", () => {
		expect(THEMES.filter((one) => isActive(one, FACTORY))).toEqual([theme("bloom")]);
	});
	test("a theme is on only while everything it sets stays the same", () => {
		const { look } = theme("titicaca");
		const now = { ...FACTORY, ...look, color: look.color!.toLowerCase() };
		expect(isActive(theme("titicaca"), now)).toBe(true);
		expect(isActive(theme("titicaca"), { ...now, opacity: 0.75 })).toBe(false);
		expect(isActive(theme("yungas"), now)).toBe(false);
	});
	test("Bloom does not mind which color was used before", () => {
		expect(isActive(theme("bloom"), { ...FACTORY, color: "#ff0000", saturation: 1 })).toBe(true);
	});
});

describe("applyLook", () => {
	test("is a single write", async () => {
		writes = 0;
		await applyLook(theme("titicaca").look);
		expect(writes).toBe(1);
		expect(saved.length).toBe(7);
	});
	test("one by one where the backend cannot save them together", async () => {
		batches = false;
		await applyLook(theme("bloom").look);
		batches = true;
		expect(saved.length).toBe(4);
		expect(saved.at(-1)).toBe("bloom-theme-mode=dark");
	});
	test("saves only what the look has, the mode at the end", async () => {
		await applyLook(theme("bloom").look);
		expect(saved).toEqual([
			"bloom-theme-opacity=0.8",
			"bloom-theme-blur=20",
			"bloom-theme-animated=off",
			"bloom-theme-mode=dark"
		]);
	});
	test("the last one chosen wins, whole", async () => {
		void applyLook(theme("uyuni").look);
		void applyLook(theme("yungas").look);
		await applyLook(theme("tiwanaku").look);
		const now = Object.fromEntries(saved.map((line) => line.split("=")));
		for (const [key, value] of Object.entries(theme("tiwanaku").look))
			expect(now[`bloom-theme-${key}`]).toBe(String(value));
		expect(saved.length).toBeLessThanOrEqual(7);
	});
	test("one that could not be saved says so, and does not stop the next", async () => {
		failing = true;
		const failed = applyLook(theme("uyuni").look);
		await expect(failed).rejects.toThrow("disk full");
		failing = false;
		await applyLook(theme("bloom").look);
		expect(saved.length).toBe(4);
	});
});
