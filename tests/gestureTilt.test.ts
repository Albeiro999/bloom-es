import { describe, expect, test } from "bun:test";
import { createSwipe, SWIPE_PX } from "../src/hooks/useFlip";

/** Sends the deltas 16 ms apart and says the steps that came out. */
const send = (swipe: ReturnType<typeof createSwipe>, deltas: number[], from = 0) =>
	deltas.map((delta, i) => swipe(delta, from + i * 16)).filter(Boolean);

/** What a Precision Touchpad sends once the fingers have left. */
const inertia = (from: number) => Array.from({ length: 60 }, (_, i) => from * 0.92 ** i);

describe("createSwipe", () => {
	test("a brush is not a swipe", () => {
		expect(send(createSwipe(), [10, 20, SWIPE_PX - 31])).toEqual([]);
	});

	test("adds up to one step, with its sign", () => {
		expect(send(createSwipe(), [25, 25, 25])).toEqual([1]);
		expect(send(createSwipe(), [-25, -25, -25])).toEqual([-1]);
	});

	test("the inertia of one gesture never makes a second step", () => {
		expect(send(createSwipe(), [30, 60, 90, ...inertia(90)])).toEqual([1]);
	});

	test("a wheel held to one side steps once, and again after letting go", () => {
		const swipe = createSwipe();
		expect(send(swipe, Array(20).fill(120))).toEqual([1]);
		expect(send(swipe, [120], 20 * 16 + 400)).toEqual([1]);
	});

	test("a new gesture counts as soon as the last one has faded out", () => {
		const swipe = createSwipe();
		expect(send(swipe, [80, 40, 10, 2])).toEqual([1]);
		expect(send(swipe, [-40, -40], 4 * 16)).toEqual([-1]);
	});

	test("going back starts again", () => {
		expect(send(createSwipe(), [50, -50, 50, -50])).toEqual([]);
	});

	test("two slow brushes do not add up", () => {
		const swipe = createSwipe();
		expect(swipe(40, 0)).toBe(0);
		expect(swipe(40, 500)).toBe(0);
	});
});
