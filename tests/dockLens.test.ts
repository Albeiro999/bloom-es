import { describe, expect, test } from "bun:test";
import {
	LENS_DEFAULTS,
	LENS_MODES,
	LENS_OVERFLOW,
	LENS_REACH,
	createDockLens,
	lensFrame,
	lensLayout,
	lensOverflow,
	lensScale,
	parseLens,
	type LensItem,
	type LensOptions,
	type LensState
} from "../src/dockLens";

describe("lensScale", () => {
	test("crece 1.35 bajo el puntero y vuelve a 1 a los 120 px", () => {
		expect(lensScale(0)).toBeCloseTo(1.35, 6);
		expect(lensScale(LENS_REACH)).toBe(1);
		expect(lensScale(LENS_REACH + 50)).toBe(1);
	});

	test("sigue la curva del plano", () => {
		const d = 48;
		expect(lensScale(d)).toBeCloseTo(1 + 0.35 * Math.cos((Math.PI / 2) * (d / 120)) ** 2, 6);
		expect(lensScale(60)).toBeCloseTo(1.175, 3);
	});

	test("es simétrica y nunca sale de 1 a 1.35", () => {
		for (let d = 0; d <= 140; d += 7) {
			expect(lensScale(-d)).toBe(lensScale(d));
			expect(lensScale(d)).toBeGreaterThanOrEqual(1);
			expect(lensScale(d)).toBeLessThanOrEqual(1.35 + 1e-9);
		}
	});

	test("los vecinos (36 px con 12 de separación) nunca se pisan", () => {
		for (let x = 0; x <= 48; x += 2) {
			const grown = 18 * lensScale(x) + 18 * lensScale(48 - x);
			expect(grown).toBeLessThan(48);
		}
	});

	test("un valor inválido no agranda nada", () => {
		expect(lensScale(Number.NaN)).toBe(1);
	});

	test("el ícono más grande sobresale 5 px de la barra", () => {
		expect(LENS_OVERFLOW).toBe(5);
	});
});

describe("lensFrame", () => {
	const rest: LensState = { x: 0, strength: 0 };
	const run = (state: LensState, pointer: number | null, frames: number, ms = 16) => {
		for (let i = 0; i < frames; i++) state = lensFrame(state, pointer, ms);
		return state;
	};

	test("se abre donde entró el puntero, de a poco", () => {
		const first = lensFrame(rest, 300, 16);
		expect(first.x).toBe(300);
		expect(first.strength).toBeGreaterThan(0.1);
		expect(first.strength).toBeLessThan(0.4);
	});

	test("sigue al puntero sin saltar y termina quieta sobre él", () => {
		const open = run(rest, 300, 60);
		expect(open).toEqual({ x: 300, strength: 1 });
		const next = lensFrame(open, 360, 16);
		expect(next.x).toBeGreaterThan(300);
		expect(next.x).toBeLessThan(360);
		expect(run(open, 360, 60)).toEqual({ x: 360, strength: 1 });
	});

	test("al salir se cierra en el lugar y queda en cero", () => {
		const open = run(rest, 300, 60);
		const leaving = lensFrame(open, null, 16);
		expect(leaving.x).toBe(300);
		expect(leaving.strength).toBeLessThan(1);
		expect(run(open, null, 60)).toEqual({ x: 300, strength: 0 });
	});

	test("dura lo mismo a 60 y a 165 cuadros por segundo", () => {
		const slow = run(rest, 300, 12, 1000 / 60);
		const fast = run(rest, 300, 33, 1000 / 165);
		expect(fast.strength).toBeCloseTo(slow.strength, 6);
	});
});

/** A row as the Dock lays it out: 48 px per icon, and dividers of 1 px with their margin. */
function rowOf(icons: number, fit = 1, dividers: number[] = []): LensItem[] {
	const items: LensItem[] = [];
	let x = 8;
	for (let i = 0; i < icons; i++) {
		if (dividers.includes(i)) {
			items.push({ centre: x + 2.5 * fit, width: 0 });
			x += 17 * fit;
		}
		items.push({ centre: x + 18 * fit, width: 36 * fit });
		x += 48 * fit;
	}
	return items;
}
const PEAKS = [1.1, 1.35, 1.6, 1.8];

describe("lensLayout", () => {
	test("no icon steps on another: the gap between them is always the one at rest", () => {
		for (const fit of [1, 0.6])
			for (const mode of LENS_MODES)
				for (const peak of PEAKS) {
					const row = rowOf(14, fit, [5, 10]);
					for (let pointer = -20; pointer < 760; pointer += 3)
						for (const strength of [0.3, 1]) {
							const { places } = lensLayout(row, pointer, strength, { mode, peak });
							const edges = row.map(({ centre, width }, i) => {
								const half = (width * places[i].scale) / 2;
								return [centre + places[i].dx - half, centre + places[i].dx + half];
							});
							for (let i = 1; i < row.length; i++) {
								const gap =
									row[i].centre - row[i].width / 2 - (row[i - 1].centre + row[i - 1].width / 2);
								expect(edges[i][0] - edges[i - 1][1]).toBeCloseTo(gap, 6);
							}
						}
				}
	});

	test("what is under the pointer is what would be there at rest, so it takes the click", () => {
		const row = rowOf(10);
		for (const peak of PEAKS)
			for (let pointer = 0; pointer < 490; pointer += 1) {
				const { places } = lensLayout(row, pointer, 1, { mode: "wave", peak });
				const at = (left: number, right: number) => pointer > left && pointer < right;
				row.forEach(({ centre, width }, i) => {
					const shown = centre + places[i].dx;
					const half = (width * places[i].scale) / 2;
					expect(at(shown - half + 1e-6, shown + half - 1e-6)).toBe(
						at(centre - width / 2 + 1e-6, centre + width / 2 - 1e-6)
					);
				});
			}
	});

	test("the icon in the middle of the lens stays, and the row opens to both sides", () => {
		const row = rowOf(9);
		const { places, before, after } = lensLayout(row, row[4].centre);
		expect(places[4]).toEqual({ scale: 1.35, dx: 0, dy: 0, glow: 0 });
		expect(before).toBeCloseTo(after, 9);
		expect(places[0].dx).toBeCloseTo(-before, 9);
		expect(places[8].dx).toBeCloseTo(after, 9);
		// All that the icons have grown is what the bar needs.
		const grown = places.reduce((sum, { scale }) => sum + 36 * (scale - 1), 0);
		expect(before + after).toBeCloseTo(grown, 9);
	});

	test("the bar does not grow where the pointer comes in or goes out", () => {
		const row = rowOf(9);
		expect(lensLayout(row, 0).before).toBe(0);
		expect(lensLayout(row, 500).after).toBeCloseTo(0, 9);
	});

	test("moves without jumps as the pointer goes by", () => {
		const row = rowOf(12, 1, [4]);
		let last = lensLayout(row, 0, 1, { mode: "wave", peak: 1.8 }).places;
		for (let pointer = 0.5; pointer < 600; pointer += 0.5) {
			const { places } = lensLayout(row, pointer, 1, { mode: "wave", peak: 1.8 });
			places.forEach(({ dx }, i) => expect(Math.abs(dx - last[i].dx)).toBeLessThan(1));
			last = places;
		}
	});

	test("each mode moves only what it says", () => {
		const row = rowOf(9);
		const at = (mode: LensOptions["mode"]) =>
			lensLayout(row, row[4].centre, 1, { mode, peak: 1.35 });
		const lift = at("pop-lift").places;
		expect(lift[4].scale).toBeCloseTo(1.14, 9);
		// Growing and rising, it gets as high as in the wave.
		expect(36 * (lift[4].scale - 1) - lift[4].dy).toBeCloseTo(36 * 0.35, 9);
		expect(lift[2]).toMatchObject({ scale: 1, dy: -0 });
		const glow = at("flat-glow");
		expect([glow.before, glow.after]).toEqual([0, 0]);
		for (const { scale, dx, dy } of glow.places) expect([scale, dx, dy + 0]).toEqual([1, 0, 0]);
		expect(glow.places[4].glow).toBe(1);
		expect(glow.places[0].glow).toBe(0);
	});

	test("closed, or without icons, nothing moves", () => {
		const { places, before, after } = lensLayout(rowOf(5), 100, 0);
		expect([before, after]).toEqual([0, 0]);
		for (const { scale, dx } of places) expect([scale, dx]).toEqual([1, 0]);
		expect(lensLayout([], 100)).toEqual({ places: [], before: 0, after: 0 });
	});
});

describe("parseLens", () => {
	test("keeps the size between 1.1 and 1.8, and falls back to how it comes", () => {
		expect(parseLens(null, null)).toEqual(LENS_DEFAULTS);
		expect(parseLens("zoom", "abc")).toEqual(LENS_DEFAULTS);
		expect(parseLens("pop-lift", "3")).toEqual({ mode: "pop-lift", peak: 1.8 });
		expect(parseLens("flat-glow", "1")).toEqual({ mode: "flat-glow", peak: 1.1 });
	});

	test("says how far the icons stick out of the bar", () => {
		const out = (mode: LensOptions["mode"], peak: number) => lensOverflow({ mode, peak });
		expect(out("wave", 1.8)).toBe(21);
		expect(out("wave", 1.1)).toBe(0);
		expect(out("pop-lift", 1.35)).toBe(LENS_OVERFLOW);
		expect(out("flat-glow", 1.8)).toBe(0);
	});
});

describe("createDockLens", () => {
	type Style = Record<string, string>;
	const globals = globalThis as Record<string, unknown>;
	const before = {
		requestAnimationFrame: globals.requestAnimationFrame,
		cancelAnimationFrame: globals.cancelAnimationFrame
	};
	let next: ((now: number) => void) | null = null;
	const run = (frames: number) => {
		let ran = 0;
		for (; ran < frames && next; ran++) {
			const draw = next;
			next = null;
			draw((ran + 1) * 6);
		}
		return ran;
	};

	/** Five icons with a divider before the fourth, in a bar with its glass. */
	function dock() {
		const surface = { style: {} as Style, offsetWidth: 300 };
		const parts = rowOf(5, 1, [3]).map(({ centre, width }) => {
			const style: Style = {};
			const dots = { style: {} as Style };
			const box = {
				offsetWidth: width,
				getBoundingClientRect: () => ({ left: centre - width / 2, width }),
				querySelector: () => dots
			};
			const classList = { contains: () => !width };
			return { style, dots, classList, parentElement: box, ...(width ? {} : box) };
		});
		const element = { querySelector: () => surface, querySelectorAll: () => parts };
		return { surface, parts, lens: createDockLens(() => element as never) };
	}

	test("opens the row in the compositor, rests with the pointer, and leaves no trace", () => {
		Object.assign(globals, {
			requestAnimationFrame: (draw: (now: number) => void) => ((next = draw), 1),
			cancelAnimationFrame: () => void (next = null)
		});
		const { surface, parts, lens } = dock();
		lens.move(26);
		expect(run(1000)).toBeLessThan(200);
		const [first, , , divider, , last] = parts;
		expect(first.style.scale).toBe("1.3500");
		expect(first.style.translate).toBe("0.00px 0.00px 0px");
		expect(last.style.scale).toBe("");
		const away = parseFloat(last.style.translate);
		expect(away).toBeGreaterThan(10);
		expect(last.dots.style.translate).toBe(`${away.toFixed(2)}px`);
		expect(divider.style.transform).toStartWith("translateX(");
		expect(parseFloat(surface.style.scale)).toBeGreaterThan(1.05);
		// With the pointer still there is not one more frame.
		expect(run(10)).toBe(0);

		lens.leave();
		run(1000);
		for (const { style, dots } of parts)
			for (const value of [...Object.values(style), ...Object.values(dots.style)])
				expect(value).toBe("");
		expect(Object.values(surface.style)).toEqual(["", ""]);

		lens.configure({ mode: "flat-glow", peak: 1.35 });
		lens.move(26);
		run(1000);
		expect(first.style.filter).toBe("brightness(1.350)");
		expect(first.style.scale).toBe("");
		lens.stop();
		expect(first.style.filter).toBe("");
		expect(next).toBeNull();
		Object.assign(globals, before);
	});
});
