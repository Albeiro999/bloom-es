import { describe, expect, jest, test } from "bun:test";
import {
	createLongPress,
	createTouchSwipe,
	isTouch,
	LONG_PRESS_MS,
	parseTouchMode,
	showsTouch,
	swipeStep
} from "../src/touch";

const finger = (clientX: number, clientY = 0, pointerId = 1) => ({
	pointerType: "touch",
	pointerId,
	clientX,
	clientY
});
const mouse = { ...finger(0), pointerType: "mouse" };

describe("when things are as big as a finger", () => {
	test("the mode that is kept", () => {
		expect(parseTouchMode("on")).toBe("on");
		expect(parseTouchMode("off")).toBe("off");
		expect(parseTouchMode(null)).toBe("auto");
	});

	test("on its own, by what it was used with last", () => {
		expect(showsTouch("auto", { tablet: false, last: null })).toBe(false);
		expect(showsTouch("auto", { tablet: true, last: null })).toBe(true);
		expect(showsTouch("auto", { tablet: true, last: "mouse" })).toBe(false);
		expect(showsTouch("auto", { tablet: false, last: "touch" })).toBe(true);
	});

	test("always or never when it is chosen", () => {
		expect(showsTouch("on", { tablet: false, last: "mouse" })).toBe(true);
		expect(showsTouch("off", { tablet: true, last: "touch" })).toBe(false);
	});

	test("a pen is a finger, a mouse is not", () => {
		expect(isTouch({ pointerType: "pen" })).toBe(true);
		expect(isTouch(mouse)).toBe(false);
	});
});

describe("a finger that goes sideways", () => {
	test("to the left is the next one", () => {
		expect(swipeStep(-48, 0)).toBe(1);
		expect(swipeStep(60, 10)).toBe(-1);
	});

	test("not with a short one, nor with one that goes down", () => {
		expect(swipeStep(-47, 0)).toBe(0);
		expect(swipeStep(-60, 50)).toBe(0);
	});

	test("one step for each time it is put down", () => {
		const swipe = createTouchSwipe();
		swipe.down(finger(200));
		expect(swipe.move(finger(180))).toBe(0);
		expect(swipe.move(finger(140))).toBe(1);
		expect(swipe.move(finger(20))).toBe(0);
		swipe.down(finger(0));
		expect(swipe.move(finger(100, 0, 2))).toBe(0);
		expect(swipe.move(finger(100))).toBe(-1);
		swipe.down(finger(0));
		swipe.end();
		expect(swipe.move(finger(100))).toBe(0);
	});

	test("the mouse has its own ways", () => {
		const swipe = createTouchSwipe();
		swipe.down(mouse);
		expect(swipe.move({ ...mouse, clientX: 100 })).toBe(0);
	});
});

describe("a finger that stays", () => {
	const held = (run: (press: ReturnType<typeof createLongPress>, done: string[]) => void) => {
		jest.useFakeTimers();
		try {
			run(createLongPress(), []);
		} finally {
			jest.useRealTimers();
		}
	};

	test("a step at 450 ms and the other one at 900", () =>
		held((press, done) => {
			press.down(finger(0), () => done.push("preview"), () => done.push("menu"));
			jest.advanceTimersByTime(LONG_PRESS_MS - 1);
			expect(done).toEqual([]);
			jest.advanceTimersByTime(1);
			expect(done).toEqual(["preview"]);
			jest.advanceTimersByTime(LONG_PRESS_MS);
			expect(done).toEqual(["preview", "menu"]);
		}));

	test("it may shake, but not leave", () =>
		held((press, done) => {
			press.down(finger(0), () => done.push("menu"));
			press.move(finger(8));
			jest.advanceTimersByTime(LONG_PRESS_MS);
			expect(done).toEqual(["menu"]);
			press.down(finger(0), () => done.push("again"));
			press.move(finger(14));
			jest.advanceTimersByTime(LONG_PRESS_MS);
			expect(done).toEqual(["menu"]);
		}));

	test("lifted before its time, or with a mouse, nothing", () =>
		held((press, done) => {
			press.down(finger(0), () => done.push("menu"));
			press.cancel();
			press.down(mouse, () => done.push("menu"));
			jest.advanceTimersByTime(LONG_PRESS_MS * 2);
			expect(done).toEqual([]);
		}));
});
