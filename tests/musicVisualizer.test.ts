import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
	VISUALIZERS,
	canDraw,
	ease,
	parseVisualizer,
	spread,
	stepPeak
} from "../src/components/MusicVisualizer";

describe("parseVisualizer", () => {
	test("knows its variants and nothing else", () => {
		for (const variant of VISUALIZERS) expect(parseVisualizer(variant)).toBe(variant);
		for (const raw of [undefined, null, "", "bars", 3, {}]) expect(parseVisualizer(raw)).toBeNull();
	});
});

describe("spread", () => {
	test("takes the range of the bands to 0..1, keeping the ends", () => {
		const out = spread([0.18, 1], new Float32Array(3));
		expect(out[0]).toBe(0);
		expect(out[1]).toBeCloseTo(0.5);
		expect(out[2]).toBe(1);
	});
	test("tolerates nothing, garbage and out of range", () => {
		expect([...spread([], new Float32Array([1, 1]))]).toEqual([0, 0]);
		expect([...spread([NaN, 9, -9], new Float32Array(3))]).toEqual([0, 1, 0]);
		expect(spread([1], new Float32Array(1))[0]).toBe(1);
	});
});

/** The peak after `ms`, at a frame rate. */
function fall(fps: number, ms: number, floor = 0) {
	let state = { peak: 1, heldMs: 0 };
	for (let i = 0; i < Math.round((ms * fps) / 1000); i++)
		state = stepPeak(state.peak, floor, state.heldMs, 1000 / fps);
	return state.peak;
}

describe("stepPeak", () => {
	test("holds, then falls the same at 30 and 60 fps", () => {
		expect(fall(60, 400)).toBe(1);
		expect(fall(30, 800)).toBeLessThan(1);
		expect(fall(30, 800)).toBeCloseTo(fall(60, 800), 3);
	});
	test("never goes under the level", () => {
		expect(fall(30, 5000, 0.4)).toBe(0.4);
		expect(stepPeak(0.2, 0.9, 300, 33)).toEqual({ peak: 0.9, heldMs: 0 });
	});
});

describe("ease", () => {
	test("does not depend on the frame rate, and rises and falls at its own pace", () => {
		let [slow, fast] = [0, 0];
		for (let i = 0; i < 6; i++) slow = ease(slow, 1, 1000 / 30, 50, 200);
		for (let i = 0; i < 12; i++) fast = ease(fast, 1, 1000 / 60, 50, 200);
		expect(slow).toBeCloseTo(fast, 6);
		expect(ease(0, 1, 33, 50, 200)).toBeGreaterThan(1 - ease(1, 0, 33, 50, 200));
	});
});

describe("canDraw", () => {
	const on = { isPlaying: true, paused: false, saver: false, still: false, hidden: false };
	test("draws only when nothing forbids it", () => {
		expect(canDraw(on)).toBe(true);
		expect(canDraw({ ...on, isPlaying: false })).toBe(false);
		for (const key of ["paused", "saver", "still", "hidden"] as const)
			expect(canDraw({ ...on, [key]: true })).toBe(false);
	});
});

test("nothing renders per frame and nothing expensive is painted", () => {
	for (const file of ["MusicVisualizer.tsx", "MusicVisualizer.css"]) {
		const source = readFileSync(new URL(`../src/components/${file}`, import.meta.url), "utf8");
		for (const banned of ["useState", "setState", "shadowBlur", "blur("])
			expect(source).not.toContain(banned);
	}
});
