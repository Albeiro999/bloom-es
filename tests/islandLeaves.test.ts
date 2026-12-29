import { describe, expect, test } from "bun:test";
import { formatBytes } from "../src/components/StatusMetricsWidget";
import { formatTimer, timerClock, timerShare } from "../src/components/TimerDisplay";

describe("the leaves of the Island", () => {
	test("the timer reads in minutes and seconds", () => {
		expect([0, 9, 60, 1500, 6000].map(formatTimer)).toEqual([
			"0:00",
			"0:09",
			"1:00",
			"25:00",
			"100:00"
		]);
	});

	test("its share stays between 0 and 1, also with no total", () => {
		expect(timerShare(1500, 1500)).toBe(0);
		expect(timerShare(375, 1500)).toBe(0.75);
		expect(timerShare(0, 1500)).toBe(1);
		expect(timerShare(2000, 1500)).toBe(0);
		expect(timerShare(10, 0)).toBe(0);
	});

	test("the clock only tells of changes", () => {
		let told = 0;
		const stop = timerClock.watch(() => told++);
		timerClock.set(10);
		timerClock.set(10);
		timerClock.set(9);
		stop();
		timerClock.set(0);
		expect(told).toBe(2);
	});

	test("speeds are short", () => {
		expect([512, 2048, 3 * 1024 * 1024].map(formatBytes)).toEqual(["512B", "2.0K", "3.0M"]);
	});
});
