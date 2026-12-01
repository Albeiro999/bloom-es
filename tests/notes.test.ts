import { describe, expect, test } from "bun:test";

import { NOTES_MAX_LENGTH, clampNotes } from "../src/notes";

describe("clampNotes", () => {
	test("deja pasar texto corto", () => {
		expect(clampNotes("hola")).toBe("hola");
	});
	test("acepta exactamente el máximo", () => {
		const text = "a".repeat(NOTES_MAX_LENGTH);
		expect(clampNotes(text)).toBe(text);
	});
	test("recorta lo que pasa de 5000", () => {
		expect(NOTES_MAX_LENGTH).toBe(5000);
		expect(clampNotes("a".repeat(NOTES_MAX_LENGTH + 10))).toHaveLength(NOTES_MAX_LENGTH);
	});
	test("no parte un par sustituto en el corte", () => {
		const result = clampNotes(`${"a".repeat(NOTES_MAX_LENGTH - 1)}😀`);
		expect(result).toHaveLength(NOTES_MAX_LENGTH - 1);
		expect(result).toBe("a".repeat(NOTES_MAX_LENGTH - 1));
	});
});
