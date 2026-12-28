import { expect, test } from "bun:test";
import { dockStep, keptRow } from "../src/dockKeyboard";

test("arrows, Home and End move along the bar and wrap", () => {
	expect(dockStep("ArrowRight", 2, 3)).toBe(0);
	expect(dockStep("ArrowLeft", 0, 3)).toBe(2);
	expect(dockStep("Home", 2, 3)).toBe(0);
	expect(dockStep("End", 0, 3)).toBe(2);
	expect(dockStep("ArrowUp", 1, 3)).toBeNull();
	expect(dockStep("a", 1, 3)).toBeNull();
});

test("the highlight follows its row only while rows are added", () => {
	expect(keptRow(["a", "b"], ["a", "x", "b"], 1)).toBe(2);
	expect(keptRow(["a", "b"], ["b"], 1)).toBe(-1);
	expect(keptRow(["a"], ["a", "b"], -1)).toBe(-1);
});
