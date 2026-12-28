import { expect, test } from "bun:test";
import { greetingDay, partOfDay } from "../src/dayGreeting";

const at = (day: number, hour: number) => new Date(2026, 11, day, hour, 30);

test("a new day starts at 4, not at midnight", () => {
	expect(greetingDay(at(27, 1))).toBe(greetingDay(at(26, 22)));
	expect(greetingDay(at(27, 4))).not.toBe(greetingDay(at(26, 22)));
	expect(greetingDay(at(27, 4))).toBe(greetingDay(at(27, 23)));
	// Also across months and years.
	expect(greetingDay(new Date(2027, 0, 1, 2))).toBe(greetingDay(at(31, 20)));
});

test("says good morning, afternoon or evening by the clock", () => {
	expect([1, 4, 11, 12, 18, 19, 23].map((hour) => partOfDay(at(26, hour)))).toEqual([
		"night",
		"morning",
		"morning",
		"afternoon",
		"afternoon",
		"night",
		"night"
	]);
});
