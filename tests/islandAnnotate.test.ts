import { describe, expect, test } from "bun:test";
import { arrowHead, box, mosaicBlock } from "../src/components/AnnotateCaptureModal.draw";

describe("annotating a screenshot", () => {
	test("a box dragged backwards is the same box", () => {
		expect(box({ x: 30, y: 40 }, { x: 10, y: 5 }, 100, 100)).toEqual({
			x: 10,
			y: 5,
			width: 20,
			height: 35
		});
	});

	test("a box stays inside the image", () => {
		expect(box({ x: -20, y: 50 }, { x: 140, y: 200 }, 100, 80)).toEqual({
			x: 0,
			y: 50,
			width: 100,
			height: 30
		});
	});

	test("the head of an arrow is behind its tip, one corner on each side", () => {
		const [a, b] = arrowHead({ x: 0, y: 0 }, { x: 100, y: 0 }, 20);
		expect(a.x).toBeCloseTo(100 - 20 * Math.cos(Math.PI / 6));
		expect(b.x).toBeCloseTo(a.x);
		expect(a.y).toBeCloseTo(-10);
		expect(b.y).toBeCloseTo(10);
	});

	test("mosaic blocks are never small", () => {
		expect(mosaicBlock(1, 1)).toBe(12);
		expect(mosaicBlock(600, 40)).toBe(12);
		expect(mosaicBlock(600, 300)).toBe(50);
	});
});
