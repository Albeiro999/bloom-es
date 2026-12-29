import { beforeAll, describe, expect, mock, test } from "bun:test";
import { readdirSync } from "node:fs";
import { apcaContrast, hexToRgb, LC_PRIMARY, rgbToOklch } from "../src/colorEngine";

const SRC = `${import.meta.dir}/../src`;
// Bun does not know `?react`, and the drawings do not matter here.
for (const file of readdirSync(`${SRC}/weatherArt`))
	mock.module(`${SRC}/weatherArt/${file}?react`, () => ({ default: () => null }));
globalThis.localStorage ??= { getItem: () => null } as unknown as Storage;

let engine: typeof import("../src/circadian");
beforeAll(async () => {
	engine = await import("../src/circadian");
});

describe("circadianTarget", () => {
	test("white by day, warmest at sunset, dimmest at night", () => {
		const at = (hour: number) => engine.circadianTarget(hour, 6, 18.5);
		expect(at(12)).toEqual({ warmth: 0, dim: 0 });
		expect(at(18.4)).toEqual({ warmth: 1, dim: 0.5 });
		expect(at(2)).toEqual({ warmth: 0.55, dim: 1 });
		expect(at(23)).toEqual(at(2));
	});

	test("goes from one light to the next without jumps", () => {
		let last = engine.circadianTarget(0, 6, 18.5);
		for (let hour = 1 / 6; hour <= 24; hour += 1 / 6) {
			const next = engine.circadianTarget(hour, 6, 18.5);
			expect(Math.abs(next.warmth - last.warmth)).toBeLessThan(0.15);
			expect(Math.abs(next.dim - last.dim)).toBeLessThan(0.15);
			last = next;
		}
	});
});

describe("weatherTint", () => {
	test("a clear sky leaves no color, and a storm the most", () => {
		expect(engine.weatherTint(0).amount).toBe(0);
		expect(engine.weatherTint(95)).toEqual({ hue: 295, amount: 1 });
		expect(engine.weatherTint(61).amount).toBeLessThan(engine.weatherTint(65).amount);
		expect(engine.weatherTint(3).amount).toBeGreaterThan(0);
	});
});

describe("tintTheme", () => {
	const theme = (glass: string, solid: string, accent = "#007aff") => {
		const values: Record<string, string> = {
			"--bloom-bg": glass,
			"--bloom-bg-expanded": glass,
			"--bloom-bg-solid": solid,
			"--bloom-accent": accent
		};
		return (name: string) => values[name] ?? "";
	};
	const BLACK = theme("rgba(0, 0, 0, 0.8)", "#000000");
	const WHITE = theme("rgba(255, 255, 255, 0.94)", "#f5f5f7");
	const TEAL = theme("rgba(18, 74, 70, 0.8)", "#124a46", "#2bd4c0");

	test("at noon with a clear sky the theme is the one chosen", () => {
		const noon = engine.circadianTarget(12, 6, 18.5);
		expect(engine.tintTheme(BLACK, false, noon, engine.weatherTint(0))).toBeNull();
		expect(engine.tintTheme(WHITE, true, null, null)).toBeNull();
	});

	test("the text reads at any hour, under any sky and over any theme", () => {
		for (const [read, light] of [
			[BLACK, false],
			[WHITE, true],
			[TEAL, false]
		] as const)
			for (const hour of [0, 5.5, 6.4, 8, 12, 17, 18.4, 19.5])
				for (const code of [null, 0, 3, 45, 65, 75, 99]) {
					const out = engine.tintTheme(
						read,
						light,
						engine.circadianTarget(hour, 6, 18.5),
						code === null ? null : engine.weatherTint(code)
					);
					if (!out) continue;
					const [ink, paper] = [out["--bloom-text"], out["--bloom-bg-solid"]].map(hexToRgb);
					expect(Math.abs(apcaContrast(ink, paper))).toBeGreaterThanOrEqual(LC_PRIMARY - 1);
					// It does not turn a dark theme into a light one, nor the other way.
					expect(rgbToOklch(paper)[0] > 0.6).toBe(light);
				}
	});

	test("it keeps how transparent the glass is, and waits for a theme to be there", () => {
		const dusk = engine.circadianTarget(18.4, 6, 18.5);
		expect(engine.tintTheme(BLACK, false, dusk, null)!["--bloom-bg"]).toEndWith(", 0.8)");
		expect(engine.tintTheme(() => "", false, dusk, null)).toBeNull();
	});
});
