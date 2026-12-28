import { describe, expect, test } from "bun:test";
import {
	ONBOARDING_DEFAULTS,
	ONBOARDING_STYLES,
	onboardingValues,
	styleChanges,
	styleOf,
	type OnboardingStyle
} from "../src/onboardingState";

/** The settings after choosing styles one after another. */
function choose(start: Record<string, string>, ...styles: OnboardingStyle[]) {
	let values = start;
	let undo: Record<string, string> = {};
	for (const style of styles) {
		const next = styleChanges(style, values, undo);
		values = { ...values, ...next.changes };
		undo = next.undo;
	}
	return values;
}

describe("settings the welcome reads", () => {
	test("a new installation is the minimal style", () => {
		expect(onboardingValues({})).toEqual(ONBOARDING_DEFAULTS);
		expect(styleOf(onboardingValues({}))).toBe("minimal");
	});

	test("values of any type and the old name of the smart mode", () => {
		const values = onboardingValues({ "bloom-dock-lens": true, "bloom-dock-mode": "auto-hide" });
		expect(values["bloom-dock-lens"]).toBe("true");
		expect(values["bloom-dock-mode"]).toBe("smart");
	});

	test("a mix of one's own is none of the styles", () => {
		expect(styleOf(onboardingValues({ "bloom-dock-lens": "true" }))).toBeNull();
	});
});

describe("choosing a style", () => {
	test("each one is recognized after choosing it", () => {
		for (const style of Object.keys(ONBOARDING_STYLES) as OnboardingStyle[]) {
			expect(styleOf(choose(ONBOARDING_DEFAULTS, style))).toBe(style);
		}
	});

	test("nothing of the style before is left", () => {
		const full = choose(ONBOARDING_DEFAULTS, "full");
		expect(choose(ONBOARDING_DEFAULTS, "colorful", "full")).toEqual(full);
		expect(choose(ONBOARDING_DEFAULTS, "colorful", "full", "minimal")).toEqual(ONBOARDING_DEFAULTS);
	});

	test("what the user had comes back when leaving a style that replaced it", () => {
		const mine = onboardingValues({
			"bloom-theme-mode": "custom",
			"bloom-theme-color": "#ff0000",
			"bloom-notch-notes-enabled": "true"
		});
		const after = choose(mine, "colorful", "full");
		expect(after["bloom-theme-color"]).toBe("#ff0000");
		expect(choose(mine, "colorful")["bloom-notch-notes-enabled"]).toBe("true");
	});

	test("choosing the one in use saves nothing", () => {
		expect(styleChanges("minimal", ONBOARDING_DEFAULTS, {}).changes).toEqual({});
	});
});
