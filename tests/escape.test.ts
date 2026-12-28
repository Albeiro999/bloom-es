import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { escapeStep } from "../src/escape";

const key = (extra = {}) => ({
	key: "Escape",
	isComposing: false,
	keyCode: 27,
	defaultPrevented: false,
	...extra
});
const exit = (left: string[] = []) => ({ click: () => void left.push("exit") });

// Without a document there is no inner view: each test says which one there is.
const page = globalThis as Record<string, unknown>;
const before = page.document;
beforeAll(() => {
	page.document = { querySelectorAll: () => [] };
});
afterAll(() => {
	page.document = before;
});

describe("Escape en la Isla", () => {
	test("sale primero de la vista de adentro", () => {
		const left: string[] = [];
		expect(escapeStep(key(), "command-center", true, exit(left))).toBe("exit");
		expect(left).toEqual(["exit"]);
	});
	test("las redes y los dispositivos vuelven al Centro de control", () => {
		expect(escapeStep(key(), "wifi", true)).toBe("back");
		expect(escapeStep(key(), "bluetooth", true)).toBe("back");
	});
	test("un panel se pliega", () => {
		expect(escapeStep(key(), "calendar", true)).toBe("fold");
	});
	test("deja la tecla a quien ya la usó, a la escritura con IME y al Buscador", () => {
		const left: string[] = [];
		for (const extra of [
			{ defaultPrevented: true },
			{ isComposing: true },
			{ keyCode: 229 },
			{ key: "a" }
		])
			expect(escapeStep(key(extra), "calendar", true, exit(left))).toBeNull();
		expect(escapeStep(key(), "search", true)).toBeNull();
		expect(escapeStep(key(), "status", false)).toBeNull();
		expect(left).toEqual([]);
	});
});
