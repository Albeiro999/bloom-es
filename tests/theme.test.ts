import { afterAll, describe, expect, mock, test } from "bun:test";

// theme.ts imports modules that read localStorage at load time; bun has none.
const store = new Map<string, string>();
Object.assign(globalThis, {
	localStorage: {
		getItem: (k: string) => store.get(k) ?? null,
		setItem: (k: string, v: string) => void store.set(k, v),
		removeItem: (k: string) => void store.delete(k),
		key: (i: number) => [...store.keys()][i] ?? null,
		get length() {
			return store.size;
		}
	}
});

// The page and the backend, by hand: what is painted, and the settings that change.
const variables: Record<string, string> = {};
const attributes: Record<string, string> = {};
const classes = new Set<string>();
let accent: () => Promise<string> = async () => "#0078d4";
let wallpaper: () => Promise<unknown> = async () => null;
const globals = globalThis as Record<string, unknown>;
const before = { document: globals.document, window: globals.window };
Object.assign(globals, {
	document: {
		documentElement: {
			style: { setProperty: (name: string, value: string) => void (variables[name] = value) },
			setAttribute: (name: string, value: string) => void (attributes[name] = value),
			removeAttribute: (name: string) => void delete attributes[name],
			classList: {
				toggle: (name: string, on: boolean) => void (on ? classes.add(name) : classes.delete(name))
			}
		}
	},
	window: {
		__TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
		__TAURI_INTERNALS__: {
			transformCallback: (callback: unknown) => callback,
			invoke: async (command: string) =>
				command === "get_system_accent_color"
					? accent()
					: command === "get_wallpaper_palette"
						? wallpaper()
						: 1
		}
	}
});
// A window has one bus of settings, and in this process another test may have started it.
const bus = { ...(await import("../src/hooks/settingsBus")) };
const handlers = new Set<{ key: string; run: (value: unknown) => void }>();
mock.module("../src/hooks/settingsBus", () => ({
	...bus,
	getBootSettings: () => null,
	subscribeSetting: (key: string, run: (value: unknown) => void) => {
		const handler = { key, run };
		handlers.add(handler);
		return () => void handlers.delete(handler);
	}
}));
const send = (key: string, value: unknown) =>
	handlers.forEach((handler) => handler.key === key && handler.run(value));
afterAll(() => {
	Object.assign(globals, before);
	mock.module("../src/hooks/settingsBus", () => bus);
});

const { applyTheme, initTheme, parseBlur, parseAnimated, textOn } = await import("../src/theme");
const { apcaContrast, hexToRgb } = await import("../src/colorEngine");

describe("parseAnimated", () => {
	test("acepta los modos válidos", () => {
		expect(parseAnimated("aurora")).toBe("aurora");
		expect(parseAnimated("pulse")).toBe("pulse");
		expect(parseAnimated("off")).toBe("off");
	});
	test("null, vacío o desconocido vuelve a off", () => {
		expect(parseAnimated(null)).toBe("off");
		expect(parseAnimated("")).toBe("off");
		expect(parseAnimated("disco")).toBe("off");
	});
});

describe("parseBlur", () => {
	test("usa 20 por defecto", () => {
		expect(parseBlur(null)).toBe(20);
	});
	test("acepta valores válidos", () => {
		expect(parseBlur("35")).toBe(35);
	});
	test("recorta a 0-40", () => {
		expect(parseBlur("99")).toBe(40);
		expect(parseBlur("-3")).toBe(0);
	});
	test("basura vuelve a 20", () => {
		expect(parseBlur("abc")).toBe(20);
	});
});

describe("applyTheme", () => {
	/** The variables that were there before the tokens. */
	const bloom = () =>
		Object.fromEntries(Object.entries(variables).filter(([name]) => name.startsWith("--bloom-")));

	test("the dark theme is the one of always", async () => {
		await applyTheme("dark", "#ff0000", 0.8, 0.5, 0.15, 20, "off");
		expect(bloom()).toEqual({
			"--bloom-blur": "20px",
			"--bloom-bg": "rgba(0, 0, 0, 0.8)",
			"--bloom-bg-expanded": "rgba(0, 0, 0, 0.92)",
			"--bloom-bg-solid": "#000000",
			"--bloom-text": "#ffffff",
			"--bloom-text-muted": "rgba(255, 255, 255, 0.6)",
			"--bloom-border": "rgba(255, 255, 255, 0.1)",
			"--bloom-group-bg": "rgba(255, 255, 255, 0.04)",
			"--bloom-accent": "#007aff",
			"--bloom-on-accent": "#ffffff",
			"--bloom-scrollbar-thumb": "rgba(255, 255, 255, 0.1)"
		});
		expect([...classes].sort()).toEqual(["dark-mode", "theme-dark"]);
		expect(attributes).not.toHaveProperty("data-bloom-anim");
	});

	test("the light theme too, and the one of a place", async () => {
		await applyTheme("light", "#ff0000", 0.8, 0.5, 0.15, 20, "pulse");
		expect(bloom()).toMatchObject({
			"--bloom-bg": "rgba(255, 255, 255, 0.94)",
			"--bloom-bg-expanded": "rgba(245, 245, 247, 1)",
			"--bloom-bg-solid": "#f5f5f7",
			"--bloom-text": "#1c1c1e",
			"--bloom-text-muted": "rgba(28, 28, 30, 0.72)",
			"--bloom-border": "rgba(0, 0, 0, 0.12)"
		});
		expect([...classes].sort()).toEqual(["light-mode", "theme-light"]);
		expect(attributes["data-bloom-anim"]).toBe("pulse");

		await applyTheme("custom", "#38A3DE", 0.8, 0.7, 0.2, 20, "off");
		expect(bloom()).toMatchObject({
			"--bloom-bg": "rgba(15, 62, 87, 0.8)",
			"--bloom-text": "#ffffff",
			"--bloom-text-muted": "rgba(255, 255, 255, 0.65)",
			"--bloom-accent": "#38A3DE"
		});
		expect([...classes].sort()).toEqual(["dark-mode", "theme-custom"]);
	});

	test("yellow and cyan glass, that had white text, are read now", async () => {
		for (const [color, hex] of [
			["#ffff00", "#ffff00"],
			["#00ffff", "#00ffff"]
		]) {
			await applyTheme("custom", color, 0.8, 1, 0.5, 20, "off");
			expect(variables["--bloom-bg-solid"]).toBe(hex);
			expect(
				Math.abs(apcaContrast(hexToRgb(variables["--bloom-text"]), hexToRgb(hex)))
			).toBeGreaterThanOrEqual(60);
			expect(classes.has("light-mode")).toBe(true);
		}
	});

	test("a look can bring its own glass", async () => {
		await applyTheme("custom", "#d9b45f", 0.9, 0.36, 0.11, 20, "off", "#12261c");
		expect(variables["--bloom-bg"]).toBe("rgba(18, 38, 28, 0.9)");
		expect(variables["--bloom-accent"]).toBe("#d9b45f");
		expect(classes.has("dark-mode")).toBe(true);
	});

	test("without the accent of Windows, it stays dark", async () => {
		await applyTheme("adaptive", "#ff0000", 0.8, 0.5, 0.15, 20, "off");
		expect(variables["--bloom-accent"]).toBe("#0078d4");
		expect(classes.has("theme-adaptive")).toBe(true);
		const { error } = console;
		console.error = () => {};
		accent = () => Promise.reject(new Error("no accent"));
		await applyTheme("adaptive", "#ff0000", 0.8, 0.5, 0.15, 20, "off");
		console.error = error;
		expect([...classes].sort()).toEqual(["dark-mode", "theme-dark"]);
	});
});

describe("the colors of the wallpaper", () => {
	const wear = (light = false) =>
		applyTheme("wallpaper", "#007aff", 0.5, 0.5, light ? 0.9 : 0.15, 20, "off");
	/** How the text reads on the glass, with a color of the wallpaper behind it. */
	const contrastOver = (behind: string) => {
		const [r, g, b, alpha] = variables["--bloom-bg"].match(/[\d.]+/g)!.map(Number);
		const under = hexToRgb(behind);
		const seen = [r, g, b].map((channel, i) => channel * alpha + under[i] * (1 - alpha));
		return Math.abs(apcaContrast(hexToRgb(variables["--bloom-text"]), seen as never));
	};
	const palette = (dominant: string, accentColor: string, ...colors: string[]) => ({
		dominant,
		surface: "#122031",
		accent: accentColor,
		colors: [dominant, ...colors]
	});

	test("dress Bloom, and the text reads over each one of them", async () => {
		const found = palette("#f2d7a0", "#e2683c", "#ffffff", "#2a4a7f", "#0b0d12");
		wallpaper = async () => found;
		for (const light of [false, true]) {
			await wear(light);
			expect(variables["--bloom-accent"]).toBe("#e2683c");
			for (const color of found.colors) expect(contrastOver(color)).toBeGreaterThanOrEqual(59.5);
			expect(classes.has("light-mode")).toBe(light);
		}
	});

	test("without color, or with an answer that is not one, it is the accent of Windows", async () => {
		accent = async () => "#0078d4";
		const wrong = [
			async () => palette("#808080", "#8a8a8a"),
			async () => palette("#f2d7a0", "url(x)"),
			async () => null,
			async () => {
				throw new Error("no");
			}
		];
		for (const answer of wrong) {
			wallpaper = answer;
			await wear();
			expect(variables["--bloom-accent"]).toBe("#0078d4");
		}
	});
});

describe("textOn", () => {
	test("white, unless the color is too light", () => {
		expect(["#007aff", "#000", "#ffd60a", "#fff"].map(textOn)).toEqual([
			"#ffffff",
			"#ffffff",
			"#1c1c1e",
			"#1c1c1e"
		]);
	});
});

describe("initTheme", () => {
	test("marks the look at once, and follows only what was really saved", async () => {
		store.set("bloom-theme-mode", "custom");
		store.set("bloom-theme-color", "#4FB06B");
		store.set("bloom-motion-profile", "off");
		Object.assign(globals, { navigator: { languages: ["es"] } });
		const stop = initTheme();
		expect(attributes).toMatchObject({
			"data-style": "bloom",
			"data-material": "glass",
			"data-geometry": "flare",
			"data-motion": "zero-motion"
		});
		expect(variables["--bloom-font"]).toStartWith('"Inter Variable"');
		expect(variables["--bloom-accent"]).toBe("#4FB06B");
		await Bun.sleep(0);

		// A control writes its value here before the backend has saved it.
		store.set("bloom-theme-color", "#ff0000");
		send("bloom-theme-opacity", "0.5");
		expect(variables["--bloom-bg"]).toEndWith(", 0.5)");
		expect(variables["--bloom-accent"]).toBe("#4FB06B");
		send("bloom-theme-color", "#ff0000");
		expect(variables["--bloom-accent"]).toBe("#ff0000");
		send("bloom-motion-profile", null);
		expect(attributes["data-motion"]).toBe("normal");
		send("bloom-font", "custom:Fira Code");
		expect(variables["--bloom-font"]).toStartWith('"Fira Code"');

		stop();
		await Bun.sleep(0);
		send("bloom-theme-color", "#00ff00");
		expect(variables["--bloom-accent"]).toBe("#ff0000");
	});
});
