import { describe, expect, test } from "bun:test";
import { apcaContrast, hexToRgb, semanticPalette } from "../src/colorEngine";
import { ICON_MASKS, toneOf } from "../src/dockIconStyle";
import en from "../src/i18n/locales/en.json";
import es from "../src/i18n/locales/es.json";
import {
	DEFAULT_RECIPE,
	FLOWER_FINISHES,
	FLOWER_SHAPES,
	FONTS,
	FONT_KEY,
	GEOMETRIES,
	LOOK_KEYS,
	LOOK_STYLES,
	MATERIALS,
	RECIPE_KEY,
	base16Palette,
	decodeLook,
	encodeLook,
	fontStack,
	formOfLook,
	hydrateLook,
	parseBase16,
	readRecipe,
	recipeSettings,
	validateRecipe,
	type BloomLookRecipe
} from "../src/lookEngine";
import { MOTION_PROFILES } from "../src/motion";
import { THEMES } from "../src/settings/themes";

const RECIPE: BloomLookRecipe = {
	version: 1,
	name: "Jardín de Rocío (2)",
	style: "botanical-luxury",
	material: "ceramic",
	geometry: "capsule",
	palette: {
		mode: "custom",
		color: "#d9b45f",
		surface: "#12261c",
		saturation: 0.36,
		brightness: 0.11,
		opacity: 0.94,
		blur: 12,
		animated: "off"
	},
	font: "custom:Cascadia Code",
	flowerFinish: "porcelain",
	motion: "silk-slow"
};
const from = (settings: Record<string, string>) => readRecipe((key) => settings[key]);
const code = (value: unknown) => encodeLook(value as BloomLookRecipe);

describe("a shared code", () => {
	test("brings the same look back, as text that survives a chat", () => {
		const text = encodeLook(RECIPE);
		expect(text).toMatch(/^bloomlook1\.[\w-]+$/);
		expect(decodeLook(text)).toEqual({ ok: true, recipe: RECIPE });
		expect(decodeLook(`\n  ${text} \r\n`)).toEqual({ ok: true, recipe: RECIPE });
		expect(decodeLook(JSON.stringify(RECIPE, null, "\t"))).toEqual({ ok: true, recipe: RECIPE });
		expect(decodeLook(encodeLook(DEFAULT_RECIPE))).toEqual({ ok: true, recipe: DEFAULT_RECIPE });
	});

	test("what is not a look, or is cut, says so", () => {
		const text = encodeLook(RECIPE);
		for (const bad of [
			"",
			"hello",
			"{",
			"[]",
			"null",
			text.slice(0, -9),
			"bloomlook1.",
			"bloomlook1.%%%"
		])
			expect(decodeLook(bad), bad).toEqual({ ok: false, error: { code: "format" } });
		expect(decodeLook(" ".repeat(10) + "{" + " ".repeat(9000) + "}").ok).toBe(false);
	});

	test("one from a newer Bloom is told apart", () => {
		const newer = { ok: false, error: { code: "version" } } as const;
		expect(decodeLook("bloomlook2.abc")).toEqual(newer);
		expect(decodeLook(code({ ...RECIPE, version: 2, shine: true }))).toEqual(newer);
	});

	test("never brings CSS, addresses nor anything that is not in the list", () => {
		const { palette } = RECIPE;
		const attacks: [field: string, value: unknown][] = [
			["style", { ...RECIPE, style: "mine" }],
			["style", { ...RECIPE, style: "toString" }],
			["material", { ...RECIPE, material: "url(https://evil.example/x.png)" }],
			["geometry", { ...RECIPE, geometry: ["flare"] }],
			["motion", { ...RECIPE, motion: "" }],
			["flowerFinish", { ...RECIPE, flowerFinish: null }],
			["font", { ...RECIPE, font: 'custom:x"; background: url(//evil.example)' }],
			["font", { ...RECIPE, font: "custom:x; color: red" }],
			["font", { ...RECIPE, font: "custom:var(--x)" }],
			["font", { ...RECIPE, font: "custom:x\\22" }],
			["font", { ...RECIPE, font: "custom:" }],
			["font", { ...RECIPE, font: `custom:${"x".repeat(49)}` }],
			["font", { ...RECIPE, font: "Comic Sans MS" }],
			["name", { ...RECIPE, name: "<img src=x>" }],
			["name", { ...RECIPE, name: "https://evil.example" }],
			["name", { ...RECIPE, name: "a\nb" }],
			["name", { ...RECIPE, name: "x".repeat(41) }],
			["css", { ...RECIPE, css: "* { display: none }" }],
			["toString", { ...RECIPE, toString: "x" }],
			["version", { ...RECIPE, version: "1" }],
			["palette", { ...RECIPE, palette: [] }],
			["palette.color", { ...RECIPE, palette: { ...palette, color: "red" } }],
			["palette.color", { ...RECIPE, palette: { ...palette, color: "#fff;}" } }],
			["palette.color", { ...RECIPE, palette: { ...palette, color: "#d9b45f\n" } }],
			["palette.surface", { ...RECIPE, palette: { ...palette, surface: "var(--x)" } }],
			["palette.opacity", { ...RECIPE, palette: { ...palette, opacity: 0 } }],
			["palette.opacity", { ...RECIPE, palette: { ...palette, opacity: "0.9" } }],
			["palette.blur", { ...RECIPE, palette: { ...palette, blur: 400 } }],
			["palette.brightness", { ...RECIPE, palette: { ...palette, brightness: null } }],
			["palette.mode", { ...RECIPE, palette: { ...palette, mode: "url" } }],
			["palette.shadow", { ...RECIPE, palette: { ...palette, shadow: "0 0 1px red" } }]
		];
		for (const [field, value] of attacks) {
			const refused = { ok: false, error: { code: "value", field } };
			expect(validateRecipe(value), field).toEqual(refused as never);
			expect(decodeLook(code(value)), field).toEqual(refused as never);
		}
		const hidden = JSON.stringify(RECIPE).replace("{", '{"__proto__":{"x":1},');
		expect(decodeLook(hidden)).toEqual({ ok: false, error: { code: "value", field: "__proto__" } });
	});

	test("without one of its axes it is not a look", () => {
		for (const key of Object.keys(RECIPE).filter((key) => key !== "name")) {
			const { [key as "font"]: _, ...rest } = RECIPE;
			expect(validateRecipe(rest).ok, key).toBe(false);
		}
		const { name, ...anonymous } = RECIPE;
		expect(name && validateRecipe(anonymous).ok).toBe(true);
	});
});

describe("the look in use", () => {
	test("with nothing saved, it is Bloom as it comes", () => {
		expect(from({})).toEqual(DEFAULT_RECIPE);
		for (const broken of ["", "{", "nothing", JSON.stringify({ ...RECIPE, style: "x" })])
			expect(from({ [RECIPE_KEY]: broken })).toEqual(DEFAULT_RECIPE);
	});

	test("the settings from before are still a look", () => {
		for (const { look } of THEMES) {
			const saved = Object.entries(look).map(([key, value]) => [
				`bloom-theme-${key}`,
				String(value)
			]);
			expect(from(Object.fromEntries(saved)).palette).toEqual({
				...DEFAULT_RECIPE.palette,
				...look
			} as never);
		}
		expect(
			from({ "bloom-dock-icon-tone": "night", "bloom-motion-profile": "off", [FONT_KEY]: "system" })
		).toEqual({ ...DEFAULT_RECIPE, flowerFinish: "night", motion: "off", font: "system" });
	});

	test("a value that makes no sense does not leave Bloom without its color", () => {
		expect(
			from({
				"bloom-theme-mode": "x",
				"bloom-theme-color": "red",
				"bloom-theme-opacity": "abc",
				"bloom-theme-saturation": "7",
				"bloom-theme-blur": "-3",
				"bloom-theme-animated": "disco",
				[FONT_KEY]: "custom:a;b"
			})
		).toEqual({
			...DEFAULT_RECIPE,
			palette: { ...DEFAULT_RECIPE.palette, saturation: 1, blur: 0 }
		});
	});

	test("what a look saves is read back as the same look", () => {
		const settings = recipeSettings(RECIPE);
		expect(Object.keys(settings).sort()).toEqual([...LOOK_KEYS].sort());
		expect(from(settings)).toEqual(RECIPE);
		// Alone, as in a file from someone else, it is enough.
		expect(from({ [RECIPE_KEY]: settings[RECIPE_KEY] })).toEqual(RECIPE);
	});

	test("a finish that the windows do not know goes with its closest tone", () => {
		for (const flowerFinish of FLOWER_FINISHES) {
			const look: BloomLookRecipe = {
				...RECIPE,
				flowerFinish,
				flowerShape: "hex",
				flowerDepth: 1.3
			};
			const settings = recipeSettings(look);
			expect(["color", "porcelain", "night", "silver"]).toContain(settings["bloom-dock-icon-tone"]);
			expect(from(settings)).toEqual(look);
			// Another tone chosen in Settings is the one that counts.
			const other = toneOf(flowerFinish) === "silver" ? "night" : "silver";
			expect(from({ ...settings, "bloom-dock-icon-tone": other }).flowerFinish).toBe(other);
		}
	});

	test("the shape and the depth of the flowers can be missing, but not be wrong", () => {
		for (const part of [{ flowerShape: "star" }, { flowerDepth: 9 }, { flowerDepth: "1" }])
			expect(validateRecipe({ ...RECIPE, ...part }).ok).toBeFalse();
		expect(formOfLook(RECIPE)).toEqual({ finish: "porcelain", shape: "natural", depth: 1 });
	});

	test("it can take its colors from the wallpaper", () => {
		const look: BloomLookRecipe = { ...RECIPE, palette: { ...RECIPE.palette, mode: "wallpaper" } };
		expect(validateRecipe(look).ok).toBeTrue();
		expect(from(recipeSettings(look)).palette.mode).toBe("wallpaper");
	});

	test("a control of Settings changes its part of the look, and only that one", () => {
		const settings = recipeSettings(RECIPE);
		expect(from({ ...settings, "bloom-theme-opacity": "0.5" })).toEqual({
			...RECIPE,
			palette: { ...RECIPE.palette, opacity: 0.5 }
		});
		expect(from({ ...settings, "bloom-motion-profile": "normal" }).motion).toBe("normal");
		// Its own glass goes away with the color it came with.
		for (const change of [{ "bloom-theme-color": "#ff0000" }, { "bloom-theme-brightness": "0.3" }])
			expect(from({ ...settings, ...change }).palette.surface).toBeUndefined();
	});
});

describe("on the page", () => {
	const page = () => {
		const attributes: Record<string, string> = {};
		const variables: Record<string, string> = {};
		return {
			attributes,
			variables,
			setAttribute: (name: string, value: string) => void (attributes[name] = value),
			style: { setProperty: (name: string, value: string) => void (variables[name] = value) }
		};
	};

	test("the axes are marked for CSS", () => {
		const root = page();
		hydrateLook(RECIPE, root as never);
		expect(root.attributes).toEqual({
			"data-style": "botanical-luxury",
			"data-material": "ceramic",
			"data-geometry": "capsule",
			"data-font": "custom",
			"data-motion": "silk-slow"
		});
		expect(root.variables["--bloom-font"]).toStartWith('"Cascadia Code", "Inter Variable"');
		expect(root.variables["--motion-rate"]).toBe("1.7");
	});

	test("every font ends in the ones of Windows, and one that is not a name is ignored", () => {
		for (const font of [...FONTS, "custom:Fira Code"] as const)
			expect(fontStack(font)).toEndWith("system-ui, sans-serif");
		expect(fontStack('custom:x", url(y)')).toBe(fontStack("bloom"));
	});
});

describe("base16", () => {
	const NORD =
		"2E3440 3B4252 434C5E 4C566A D8DEE9 E5E9F0 ECEFF4 8FBCBB BF616A D08770 EBCB8B A3BE8C 88C0D0 81A1C1 B48EAD 5E81AC".split(
			" "
		);
	const name = (i: number) => `base0${i.toString(16).toUpperCase()}`;
	const colors = Object.fromEntries(NORD.map((hex, i) => [name(i), `#${hex.toLowerCase()}`]));
	const old = `scheme: "Nord"\nauthor: "arcticicestudio (https://example.com)" # theirs\n${NORD.map((hex, i) => `${name(i)}: "${hex}"`).join("\n")}\n`;
	const now = `system: "base16"\nname: "Rosé d'Or"\nvariant: dark\npalette:\r\n${NORD.map((hex, i) => `  ${name(i)}: '#${hex}' # ${i}`).join("\r\n")}`;

	test("reads the old files, the new ones, and JSON", () => {
		expect(parseBase16(old)).toEqual(colors);
		expect(parseBase16(now)).toEqual(colors);
		expect(parseBase16(JSON.stringify({ name: "Nord", palette: colors }))).toEqual(colors);
		expect(parseBase16(JSON.stringify(colors))).toEqual(colors);
	});

	test("with a color missing, repeated or that is not one, it is not a scheme", () => {
		const bad = [
			"",
			"{}",
			"{",
			old.replace(/base0F.*\n/, ""),
			old.replace("base0F", "base0E"),
			old.replace('"5E81AC"', '"red"'),
			old.replace('"5E81AC"', '"url(https://evil.example)"'),
			old.replace('"5E81AC"', '"5E81AC; background: red"'),
			`${old}base10: "000000"`,
			`${old}css: "* { color: red }"`,
			`${old}@import url(x);`,
			JSON.stringify({ palette: { ...colors, base0F: 5 } }),
			JSON.stringify({ palette: "x", ...colors }),
			old + "#".repeat(9000)
		];
		for (const text of bad) expect(parseBase16(text), text.slice(-40)).toBeNull();
	});

	test("becomes a palette that is allowed, and reads", () => {
		const palette = base16Palette(parseBase16(now)!);
		expect(palette).toMatchObject({ mode: "custom", color: "#81a1c1", surface: "#2e3440" });
		expect(validateRecipe({ ...DEFAULT_RECIPE, palette }).ok).toBe(true);
		const { tokens } = semanticPalette(hexToRgb(palette.surface!), hexToRgb(palette.color));
		expect(
			Math.abs(apcaContrast(hexToRgb(tokens["--ink-primary"]), hexToRgb("#2e3440")))
		).toBeGreaterThan(60);
	});
});

test("every option and every error has its name in both languages", () => {
	for (const { lookEngine, styles16 } of [en, es]) {
		expect(Object.keys(lookEngine.style)).toEqual([...LOOK_STYLES]);
		expect(Object.keys(lookEngine.material)).toEqual([...MATERIALS]);
		expect(Object.keys(lookEngine.geometry)).toEqual([...GEOMETRIES]);
		expect(Object.keys(lookEngine.font)).toEqual([...FONTS, "custom"]);
		expect([...Object.keys(lookEngine.flowerFinish), ...Object.keys(styles16.finish)]).toEqual([
			...FLOWER_FINISHES
		]);
		expect(Object.keys(styles16.shape)).toEqual([...FLOWER_SHAPES]);
		expect(Object.keys(styles16.mask)).toEqual([...ICON_MASKS]);
		expect(Object.keys(lookEngine.motion)).toEqual([...MOTION_PROFILES]);
		expect(Object.keys(lookEngine.error)).toEqual(["format", "version", "value"]);
	}
});
