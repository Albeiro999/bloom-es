import { expect, test } from "bun:test";
import { UndoStack } from "../src/settings/undoStack";

const LENS = "bloom-dock-lens";
const MODE = "bloom-dock-mode";

test("takes back the changes one by one, the last first", () => {
	const stack = new UndoStack();
	stack.push({ [LENS]: null }, 0);
	stack.push({ [MODE]: "smart" }, 5000);
	expect(stack.pop()).toEqual({ [MODE]: "smart" });
	expect(stack.pop()).toEqual({ [LENS]: null });
	expect(stack.pop()).toBeNull();
});

test("what a theme saves one by one is a single step", () => {
	const stack = new UndoStack();
	stack.push({ "bloom-theme-mode": "dark" }, 0);
	stack.push({ "bloom-theme-saturation": "0.5" }, 60);
	expect(stack.pop()).toEqual({ "bloom-theme-mode": "dark", "bloom-theme-saturation": "0.5" });
	expect(stack.size).toBe(0);
});

test("a slider goes back to where it started, not to its last stop", () => {
	const stack = new UndoStack();
	for (let i = 0; i < 30; i++) stack.push({ "bloom-theme-blur": String(20 + i) }, i * 1000, true);
	expect(stack.size).toBe(1);
	expect(stack.pop()).toEqual({ "bloom-theme-blur": "20" });
});

test("turning something on and restoring it right after are two steps", () => {
	const stack = new UndoStack();
	stack.push({ [LENS]: null }, 0);
	stack.push({ [LENS]: "true" }, 100);
	expect([stack.pop(), stack.pop()]).toEqual([{ [LENS]: "true" }, { [LENS]: null }]);
});

test("keeps the last 20", () => {
	const stack = new UndoStack();
	for (let i = 0; i < 25; i++) stack.push({ [i % 2 ? LENS : MODE]: String(i) }, i * 5000);
	expect(stack.size).toBe(20);
});

test("what the user made and the profiles are left out", () => {
	const stack = new UndoStack();
	stack.push({}, 0);
	stack.push({ "bloom-profiles": "[]", "bloom-dock-groups": "[]", "bloom-weather-city": "x" }, 1);
	stack.push({ "bloom-settings-advanced": "true" }, 2);
	expect(stack.size).toBe(0);
});
