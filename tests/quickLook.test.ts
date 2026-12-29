import { describe, expect, test } from "bun:test";
import {
	fitScale,
	pageAfter,
	panBy,
	readableSize,
	zoomAt
} from "../src/components/QuickLookModal.view";

const view = { scale: 1, x: 0, y: 0 };
const box = { width: 600, height: 300 };

describe("quick look", () => {
	test("zoom keeps the point under the pointer still", () => {
		expect(zoomAt(view, 2, { x: 100, y: -50 })).toEqual({ scale: 2, x: -100, y: 50 });
	});

	test("zoom stays between 25% and 800%", () => {
		expect(zoomAt(view, 100, { x: 0, y: 0 }).scale).toBe(8);
		expect(zoomAt(view, 0.001, { x: 0, y: 0 }).scale).toBe(0.25);
		expect(zoomAt({ scale: 8, x: 5, y: 5 }, 2, { x: 90, y: 90 })).toEqual({ scale: 8, x: 5, y: 5 });
	});

	test("panning stops at the picture's edges", () => {
		const picture = { width: 800, height: 200 };
		expect(panBy(view, 500, 50, picture, box)).toEqual({ scale: 1, x: 100, y: 0 });
		expect(panBy(view, -500, 0, picture, box).x).toBe(-100);
	});

	test("fit shrinks a big picture and never enlarges a small one", () => {
		expect(fitScale({ width: 1200, height: 300 }, box)).toBe(0.5);
		expect(fitScale({ width: 10, height: 10 }, box)).toBe(1);
	});

	test("sizes pick their unit", () => {
		expect(readableSize(0)).toEqual({ value: 0, unit: "byte" });
		expect(readableSize(1023)).toEqual({ value: 1023, unit: "byte" });
		expect(readableSize(1024)).toEqual({ value: 1, unit: "kilobyte" });
		expect(readableSize(3 * 1024 ** 2)).toEqual({ value: 3, unit: "megabyte" });
		expect(readableSize(2 * 1024 ** 3)).toEqual({ value: 2, unit: "gigabyte" });
	});

	test("pages stay in range", () => {
		expect(pageAfter(1, -1, 5)).toBe(1);
		expect(pageAfter(4, 3, 5)).toBe(5);
		expect(pageAfter(1, 1, 1)).toBe(1);
	});
});
