import { describe, expect, test } from "bun:test";
import { apcaContrast, hexToRgb } from "../src/colorEngine";
import { DEFAULT_RECIPE, readRecipe, recipeSettings, validateRecipe } from "../src/lookEngine";
import { COMMUNITY, HERITAGE, wearPlace, wearSwatch } from "../src/settings/palettes";
import { STYLE_RECIPES } from "../src/styles/recipes";
import { lookVariables } from "../src/theme";

const contrast = (ink: string, over: string) =>
	Math.abs(apcaContrast(hexToRgb(ink), hexToRgb(over)));
const styles = Object.values(STYLE_RECIPES);

describe("the palettes of the community", () => {
	test("are the seven, each one once, with colors that are colors", () => {
		expect(COMMUNITY.map(({ name }) => name)).toEqual([
			"Catppuccin Mocha",
			"Catppuccin Latte",
			"Nord",
			"Rosé Pine",
			"Tokyo Night",
			"Gruvbox",
			"Dracula"
		]);
		expect(new Set(COMMUNITY.map(({ id }) => id)).size).toBe(7);
		for (const { colors } of COMMUNITY)
			for (const color of colors) expect(color).toMatch(/^#[0-9a-f]{6}$/);
	});

	test("text and accents read on each one", () => {
		for (const swatch of COMMUNITY) {
			const { variables } = lookVariables({
				...DEFAULT_RECIPE,
				palette: wearSwatch(swatch, DEFAULT_RECIPE.palette)
			});
			expect(variables["--bloom-bg-solid"]).toBe(swatch.colors[0]);
			for (const level of [0, 1, 2, 3]) {
				const surface = variables[`--surface-${level}`];
				expect(contrast(variables["--ink-primary"], surface)).toBeGreaterThanOrEqual(60);
				expect(contrast(variables["--focus-ring"], surface)).toBeGreaterThanOrEqual(45);
			}
			expect(contrast(variables["--accent-ink"], variables["--accent"])).toBeGreaterThanOrEqual(45);
		}
	});

	test("only Latte is light", () => {
		const light = COMMUNITY.filter(
			(one) =>
				lookVariables({ ...DEFAULT_RECIPE, palette: wearSwatch(one, DEFAULT_RECIPE.palette) }).light
		);
		expect(light.map(({ id }) => id)).toEqual(["catppuccin-latte"]);
	});
});

describe("over a style", () => {
	test("they change its colors, and neither its glass nor anything else", () => {
		for (const style of styles) {
			const worn = [
				...COMMUNITY.map((one) => wearSwatch(one, style.palette)),
				...HERITAGE.map((one) => wearPlace(one, style.palette))
			];
			for (const palette of worn) {
				const { opacity, blur, animated } = style.palette;
				expect(palette).toMatchObject({ mode: "custom", opacity, blur, animated });
				const look = { ...style, palette };
				expect(validateRecipe(look).ok).toBeTrue();
				expect(readRecipe((key) => recipeSettings(look)[key])).toEqual(look);
			}
		}
	});

	test("the six places of Bolivia are among them, and none of the others", () => {
		expect(HERITAGE.map(({ id }) => id)).toEqual([
			"uyuni",
			"illimani",
			"titicaca",
			"yungas",
			"colorada",
			"tiwanaku"
		]);
	});
});
