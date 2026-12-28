import { describe, expect, test } from "bun:test";
import { LENS_OVERFLOW, LENS_REACH, lensFrame, lensScale, type LensState } from "../src/dockLens";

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
