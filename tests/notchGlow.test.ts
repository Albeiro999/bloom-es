import { describe, expect, test } from "bun:test";
import { glowColor, parseGlow, reactiveIntensity } from "../src/notchGlow";

describe("parseGlow", () => {
	test("acepta todos los modos válidos", () => {
		for (const mode of [
			"album",
			"accent",
			"wallpaper",
			"red",
			"orange",
			"pink",
			"purple",
			"blue",
			"green",
			"white",
			"off"
		]) {
			expect(parseGlow(mode)).toBe(mode as never);
		}
	});
	test("null, vacío o desconocido vuelve a album", () => {
		expect(parseGlow(null)).toBe("album");
		expect(parseGlow("")).toBe("album");
		expect(parseGlow("neon")).toBe("album");
	});
});

describe("glowColor", () => {
	const ctx = { accent: "#123456", wallpaper: "#abcdef" };
	test("colores fijos", () => {
		expect(glowColor("red", ctx)).toBe("#ff3b30");
		expect(glowColor("orange", ctx)).toBe("#ff9500");
		expect(glowColor("pink", ctx)).toBe("#ff2d92");
		expect(glowColor("purple", ctx)).toBe("#af52de");
		expect(glowColor("blue", ctx)).toBe("#0a84ff");
		expect(glowColor("green", ctx)).toBe("#30d158");
		expect(glowColor("white", ctx)).toBe("#f5f5f7");
	});
	test("accent y wallpaper usan el color dado", () => {
		expect(glowColor("accent", ctx)).toBe("#123456");
		expect(glowColor("wallpaper", ctx)).toBe("#abcdef");
	});
	test("accent o wallpaper sin color todavía dan null", () => {
		expect(glowColor("accent", { accent: null, wallpaper: null })).toBeNull();
		expect(glowColor("wallpaper", { accent: "#123456", wallpaper: null })).toBeNull();
	});
	test("album y off no tienen color propio", () => {
		expect(glowColor("album", ctx)).toBeNull();
		expect(glowColor("off", ctx)).toBeNull();
	});
});

describe("reactiveIntensity", () => {
	test("silencio da el mínimo y volumen máximo da 1", () => {
		expect(reactiveIntensity([0, 0, 0, 0, 0])).toBeCloseTo(0.35);
		expect(reactiveIntensity([1, 1, 1, 1, 1])).toBeCloseTo(1);
	});
	test("sin datos da el mínimo", () => {
		expect(reactiveIntensity([])).toBeCloseTo(0.35);
	});
	test("crece con el promedio", () => {
		expect(reactiveIntensity([0.8, 0.8])).toBeGreaterThan(reactiveIntensity([0.3, 0.3]));
	});
	test("se queda entre 0.35 y 1 aunque lleguen valores raros", () => {
		expect(reactiveIntensity([5, 9])).toBeLessThanOrEqual(1);
		expect(reactiveIntensity([-3, -1])).toBeGreaterThanOrEqual(0.35);
		expect(reactiveIntensity([NaN, 0.5])).toBeGreaterThanOrEqual(0.35);
	});
});
