import { describe, expect, test } from "bun:test";
import {
	CONTROL_BUTTON_IDS,
	DEFAULT_CONTROL_BUTTONS,
	FRESH_CONTROL_BUTTONS,
	MAX_CONTROL_BUTTONS,
	cleanControlButtons
} from "../src/settings/types";

describe("control center buttons", () => {
	test("keeps the saved order and drops what it does not know or repeats", () => {
		expect(cleanControlButtons("lock, mic,nope,lock,focus")).toBe("lock,mic,focus");
	});
	test("no more than fit, and none is a valid choice", () => {
		expect(cleanControlButtons(CONTROL_BUTTON_IDS.join(",")).split(",")).toHaveLength(
			MAX_CONTROL_BUTTONS
		);
		expect(cleanControlButtons("")).toBe("");
		expect(cleanControlButtons(null)).toBe("");
	});
	test("the factory buttons are all known", () => {
		for (const buttons of [DEFAULT_CONTROL_BUTTONS, FRESH_CONTROL_BUTTONS])
			expect(cleanControlButtons(buttons)).toBe(buttons);
	});
});
