import { describe, expect, test } from "bun:test";
import {
	ONBOARDING_DEFAULTS,
	onboardingValues,
	RECIPES,
	setChanges,
	setOf,
	TOOL_LEVELS,
	type Recipe
} from "../src/onboardingState";

const recipes = Object.keys(RECIPES) as Recipe[];

/** The settings after choosing recipes one after another; null leaves things as they were. */
function choose(start: Record<string, string>, ...picks: (Recipe | null)[]) {
	let values = start;
	let undo: Record<string, string> = {};
	for (const pick of picks) {
		const next = setChanges(pick ? RECIPES[pick] : {}, values, undo);
		values = { ...values, ...next.changes };
		undo = next.undo;
	}
	return values;
}

describe("settings the welcome reads", () => {
	test("a new installation has the essential tools and no recipe", () => {
		expect(onboardingValues({})).toEqual(ONBOARDING_DEFAULTS);
		expect(setOf(TOOL_LEVELS, onboardingValues({}))).toBe("essential");
		expect(setOf(RECIPES, onboardingValues({}))).toBeNull();
	});

	test("values of any type and the old name of the smart mode", () => {
		const values = onboardingValues({ "bloom-dock-lens": true, "bloom-dock-mode": "auto-hide" });
		expect(values["bloom-dock-lens"]).toBe("true");
		expect(values["bloom-dock-mode"]).toBe("smart");
	});

	test("a mix of one's own is none of the levels", () => {
		const mine = onboardingValues({ "bloom-notch-notes-enabled": "true" });
		expect(setOf(TOOL_LEVELS, mine)).toBeNull();
	});

	test("it knows the value of everything it can change, to put it back", () => {
		for (const set of [...Object.values(RECIPES), ...Object.values(TOOL_LEVELS)]) {
			for (const key of Object.keys(set)) expect(ONBOARDING_DEFAULTS).toHaveProperty(key);
		}
	});
});

describe("choosing a recipe", () => {
	test("each one is recognized after choosing it, whichever was before", () => {
		for (const before of recipes) {
			for (const recipe of recipes) {
				expect(setOf(RECIPES, choose(ONBOARDING_DEFAULTS, before, recipe))).toBe(recipe);
			}
		}
	});

	test("nothing of the recipe before is left", () => {
		const gamer = choose(ONBOARDING_DEFAULTS, "gamer");
		expect(choose(ONBOARDING_DEFAULTS, "aesthetic", "focus", "gamer")).toEqual(gamer);
	});

	test("leaving things as they were gives back what the user had", () => {
		const mine = onboardingValues({
			"bloom-theme-mode": "custom",
			"bloom-theme-color": "#ff0000",
			"bloom-notch-notes-enabled": "true"
		});
		expect(choose(mine, "aesthetic", "win11")["bloom-theme-color"]).toBe("#ff0000");
		expect(choose(mine, "aesthetic", "gamer", null)).toEqual(mine);
	});

	test("it never touches the tools, nor the tools the look", () => {
		const tools = Object.keys(TOOL_LEVELS.complete);
		for (const recipe of recipes) {
			expect(Object.keys(RECIPES[recipe]).filter((key) => tools.includes(key))).toEqual([]);
		}
	});

	test("the theme mode is saved last, also when it comes from the undo", () => {
		const toAesthetic = setChanges(RECIPES.aesthetic, ONBOARDING_DEFAULTS, {});
		const values = { ...ONBOARDING_DEFAULTS, ...toAesthetic.changes };
		for (const { changes } of [toAesthetic, setChanges(RECIPES.dev, values, toAesthetic.undo)]) {
			expect(Object.keys(changes).at(-1)).toBe("bloom-theme-mode");
		}
	});

	test("choosing the one in use saves nothing", () => {
		expect(setChanges(TOOL_LEVELS.essential, ONBOARDING_DEFAULTS, {}).changes).toEqual({});
	});
});
