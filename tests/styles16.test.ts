import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { apcaContrast, hexToRgb } from "../src/colorEngine";
import en from "../src/i18n/locales/en.json";
import es from "../src/i18n/locales/es.json";
import {
	GEOMETRIES,
	LOOK_STYLES,
	MATERIALS,
	encodeLook,
	readRecipe,
	recipeSettings,
	validateRecipe,
	type BloomLookRecipe
} from "../src/lookEngine";
import { MAX_LOOKS, keepLook, parseLooks, readShared, sameLook } from "../src/settings/LookStudio";
import { STYLED, loadStyle } from "../src/styles/loadStyle";
import { STYLE_RECIPES } from "../src/styles/recipes";
import { lookVariables } from "../src/theme";

const DIR = `${import.meta.dir}/../src/styles`;
const sheet = (name: string) => readFileSync(`${DIR}/${name}.css`, "utf8");
const styles = STYLED.map((style) => STYLE_RECIPES[style]);

describe("the 16 styles", () => {
	test("are all of the engine but Bloom, each one with its sheet and nothing left over", () => {
		expect(STYLED.length).toBe(16);
		expect([...STYLED].sort()).toEqual(LOOK_STYLES.filter((style) => style !== "bloom").sort());
		const sheets = readdirSync(DIR).filter((file) => file.endsWith(".css"));
		expect(sheets.sort()).toEqual([...STYLED, "look", "iconMask"].map((id) => `${id}.css`).sort());
	});

	test("their recipes are allowed, travel in a code and come back the same", () => {
		for (const recipe of styles) {
			expect(validateRecipe(recipe)).toEqual({ ok: true, recipe });
			expect(readShared(encodeLook(recipe), STYLE_RECIPES.bloom)).toEqual({ ok: true, recipe });
			expect(readRecipe((key) => recipeSettings(recipe)[key])).toEqual(recipe);
		}
		for (const style of LOOK_STYLES) expect(STYLE_RECIPES[style].style).toBe(style);
	});

	test("no two are alike", () => {
		for (const [i, one] of styles.entries())
			for (const other of styles.slice(i + 1)) expect(sameLook(one, other)).toBeFalse();
	});

	test("the text reads on each one, whatever wallpaper is behind the glass", () => {
		for (const recipe of styles) {
			const { variables } = lookVariables(recipe);
			const ink = hexToRgb(variables["--bloom-text"]);
			const reads = (over: readonly number[]) => Math.abs(apcaContrast(ink, over as never));
			for (const level of [0, 1, 2, 3])
				expect(reads(hexToRgb(variables[`--surface-${level}`]))).toBeGreaterThanOrEqual(60);
			const [r, g, b, alpha] = variables["--bloom-bg"].match(/[\d.]+/g)!.map(Number);
			for (const behind of [0, 255]) {
				const seen = [r, g, b].map((channel) => channel * alpha + behind * (1 - alpha));
				expect([recipe.style, behind, reads(seen) >= 60]).toEqual([recipe.style, behind, true]);
			}
		}
	});

	test("they are what they say", () => {
		const { palette: oled } = STYLE_RECIPES["oled-stealth"];
		expect([oled.surface, oled.opacity, oled.blur]).toEqual(["#000000", 1, 0]);
		expect(sheet("oled-stealth")).toContain("--look-idle: 0.58");
		expect(STYLE_RECIPES["warm-paper"].motion).toBe("zero-motion");
		expect(STYLE_RECIPES["nothing-dot-matrix"].palette.color).toBe("#d71921");
		expect(STYLE_RECIPES["botanical-luxury"].palette.color).toBe("#d8b98a");
		expect(STYLE_RECIPES["fluent-2"].palette.mode).toBe("adaptive");
		expect(STYLE_RECIPES.petalo.palette.mode).toBe("wallpaper");
	});
});

describe("their sheets", () => {
	const names = [...STYLED, "look", "iconMask"];

	test("are light, and bring nothing from outside nor filters over what moves", () => {
		for (const name of names) {
			const css = sheet(name);
			expect(statSync(`${DIR}/${name}.css`).size).toBeLessThan(name === "look" ? 22000 : 4500);
			expect(css).not.toMatch(/@import|url\((?!"data:|%23)|backdrop-filter|feDisplacementMap/);
			expect(css.replace(/url\("[^"]*"\)/g, "")).not.toMatch(/(?<![\w-])filter:/);
		}
	});

	test("each one only speaks of its own style", () => {
		for (const style of STYLED) {
			const rules = sheet(style)
				.replace(/\/\*[\s\S]*?\*\//g, "")
				.replace(/url\("[^"]*"\)/g, "")
				.matchAll(/(?:^|\})\s*([^{}@]+)\{/g);
			for (const [, selectors] of rules) expect(selectors).toContain(`[data-style="${style}"]`);
		}
	});

	test("they never change a size: the Dock is as tall as always, and is clicked where it was", () => {
		for (const style of STYLED) {
			const sized = [
				...sheet(style)
					.replace(/\/\*[\s\S]*?\*\//g, "")
					.matchAll(/([^{}]+)\{([^{}]*)\}/g)
			].filter(([, , body]) => /(?<![\w-])(width|height|padding|margin|gap|zoom):/.test(body));
			for (const [, selectors] of sized) expect(selectors).toContain(".active-indicator");
		}
	});

	test("look.css knows every material and every shape", () => {
		const css = sheet("look");
		for (const material of MATERIALS.filter((one) => one !== "glass"))
			expect(css).toContain(`[data-material="${material}"]`);
		for (const geometry of GEOMETRIES) expect(css).toContain(`[data-geometry="${geometry}"]`);
	});

	test("every variable they use is said somewhere, or has a fallback", () => {
		const said = new Set(
			names.flatMap((name) => [...sheet(name).matchAll(/(--[\w-]+):/g)].map(([, one]) => one))
		);
		const tokens = Object.keys(lookVariables(STYLE_RECIPES.bloom).variables);
		for (const one of [...tokens, "--surface-solid", "--icon-mask", "--icon-plate"]) said.add(one);
		for (const name of names)
			for (const [, used] of sheet(name).matchAll(/var\((--[\w-]+)\)/g))
				expect([name, used, said.has(used)]).toEqual([name, used, true]);
	});

	test("Bloom as it comes downloads none", async () => {
		expect(await loadStyle(STYLE_RECIPES.bloom)).toBeFalse();
	});
});

describe("the studio", () => {
	const named = (name: string, over: Partial<BloomLookRecipe> = {}) => ({
		...STYLE_RECIPES.telar,
		...over,
		name
	});

	test("keeps the looks of the user, and leaves out what is not one", () => {
		const good = named("Mi telar");
		const raw = JSON.stringify([
			good,
			{ ...good, material: "gold" },
			{ ...good, name: undefined },
			3
		]);
		expect(parseLooks(raw)).toEqual([good]);
		for (const wrong of [null, "", "{", "{}", '"x"']) expect(parseLooks(wrong)).toEqual([]);
	});

	test("one with the same name takes its place, and there is an end", () => {
		const looks = keepLook([named("A"), named("B")], named("B", { material: "paper" }));
		expect(looks.map(({ name, material }) => [name, material])).toEqual([
			["B", "paper"],
			["A", "woven"]
		]);
		let many: BloomLookRecipe[] = [];
		for (let i = 0; i < MAX_LOOKS + 5; i++) many = keepLook(many, named(`Look ${i}`));
		expect(many.length).toBe(MAX_LOOKS);
		expect(many[0].name).toBe(`Look ${MAX_LOOKS + 4}`);
	});

	test("the name does not make another look", () => {
		expect(sameLook(named("A"), named("B"))).toBeTrue();
		expect(sameLook(named("A"), named("A", { geometry: "soft" }))).toBeFalse();
	});

	test("a base16 scheme only brings its colors", () => {
		const scheme = Array.from(
			{ length: 16 },
			(_, i) => `base0${i.toString(16).toUpperCase()}: "${i === 13 ? "ff8800" : "101820"}"`
		).join("\n");
		const now = STYLE_RECIPES["cyber-hud"];
		const read = readShared(scheme, now);
		expect(read).toMatchObject({
			ok: true,
			recipe: { style: "cyber-hud", palette: { color: "#ff8800", surface: "#101820" } }
		});
		expect(readShared(`${scheme}\nurl: "x"`, now).ok).toBeFalse();
		expect(readShared("hola", now)).toEqual({ ok: false, error: { code: "format" } });
	});

	test("its texts are in both languages, with the same keys", () => {
		const keys = (value: object): string[] =>
			Object.entries(value).flatMap(([key, inside]) =>
				typeof inside === "string" ? [key] : keys(inside).map((one) => `${key}.${one}`)
			);
		expect(keys(es.styles16)).toEqual(keys(en.styles16));
		// The last one, so that the lines of the other lanes are not touched.
		for (const catalog of [en, es]) expect(Object.keys(catalog).at(-1)).toBe("styles16");
	});
});
