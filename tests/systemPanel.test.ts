import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
	DISK_SEGMENTS,
	SAMPLES,
	alertOf,
	litSegments,
	sparkPoints
} from "../src/components/SystemPanel";

describe("alertOf", () => {
	test("warns over 75 and over 90, not at them", () => {
		expect([0, 75, 75.1, 90, 90.1, 100].map(alertOf)).toEqual([
			null,
			null,
			"warm",
			"warm",
			"hot",
			"hot"
		]);
	});
});

describe("litSegments", () => {
	test("is empty only at nothing and full only when full", () => {
		expect(litSegments(0)).toBe(0);
		expect(litSegments(0.001)).toBe(1);
		expect(litSegments(0.5)).toBe(DISK_SEGMENTS / 2);
		expect(litSegments(0.995)).toBe(DISK_SEGMENTS - 1);
		expect(litSegments(1)).toBe(DISK_SEGMENTS);
	});
});

describe("sparkPoints", () => {
	test("ends at the right, and fills the width from a few readings on", () => {
		expect(sparkPoints([], 100)).toEqual([]);
		const few = sparkPoints([10, 20, 30], 100);
		expect(few[2][0]).toBe(100);
		expect(few[0][0]).toBeGreaterThan(50);
		const all = sparkPoints(Array(SAMPLES).fill(50), 100);
		expect(all[0][0]).toBeCloseTo(0);
		expect(all.at(-1)![0]).toBe(100);
	});
	test("stays inside of its box, whatever comes", () => {
		const heights = sparkPoints([0, 50, 100, 900, -4], 100).map(([, y]) => y);
		expect(heights).toEqual([97, 50, 3, 3, 97]);
		expect(sparkPoints([5], 0)[0][1]).toBe(97);
	});
});

test("its colors are only the ones of the theme", () => {
	const css = readFileSync("src/components/SystemPanel.css", "utf8");
	expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|\bwhite\b(?!-space)|\bblack\b/i);
});
