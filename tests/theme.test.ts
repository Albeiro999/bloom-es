import { describe, expect, test } from "bun:test";

// theme.ts imports modules that read localStorage at load time; bun has none.
const store = new Map<string, string>();
Object.assign(globalThis, {
	localStorage: {
		getItem: (k: string) => store.get(k) ?? null,
		setItem: (k: string, v: string) => void store.set(k, v),
		removeItem: (k: string) => void store.delete(k),
		key: (i: number) => [...store.keys()][i] ?? null,
		get length() {
			return store.size;
		}
	}
});

const { parseBlur } = await import("../src/theme");

describe("parseBlur", () => {
	test("usa 20 por defecto", () => {
		expect(parseBlur(null)).toBe(20);
	});
	test("acepta valores válidos", () => {
		expect(parseBlur("35")).toBe(35);
	});
	test("recorta a 0-40", () => {
		expect(parseBlur("99")).toBe(40);
		expect(parseBlur("-3")).toBe(0);
	});
	test("basura vuelve a 20", () => {
		expect(parseBlur("abc")).toBe(20);
	});
});
