import { describe, expect, test } from "bun:test";
import { meetingLink, nextMeeting, type CalendarEvent } from "../src/components/Calendar";

const MINUTE = 60_000;
const NOW = new Date(2026, 11, 28, 10, 0).getTime();
const event = (inMinutes: number, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
	id: `in-${inMinutes}`,
	title: "Reunión",
	start_ms: NOW + inMinutes * MINUTE,
	end_ms: NOW + (inMinutes + 30) * MINUTE,
	all_day: false,
	location: null,
	meeting_url: null,
	source_index: 0,
	...extra
});
const next = (...events: CalendarEvent[]) => nextMeeting(events, NOW);

describe("the next meeting", () => {
	test("the first within the hour", () => {
		expect(next(event(40), event(12), event(90))).toMatchObject({
			event: { id: "in-12" },
			minutes: 12,
			soon: false
		});
		expect(next(event(60))).toBeNull();
		expect(next()).toBeNull();
	});
	test("stands out from 5 minutes before to 5 after", () => {
		expect(next(event(6))?.soon).toBe(false);
		expect(next(event(5))?.soon).toBe(true);
		expect(next(event(-4))).toMatchObject({ soon: true, minutes: 0 });
		expect(next(event(-5))).toBeNull();
	});
	test("not all-day events, nor ones already over", () => {
		expect(next(event(10, { all_day: true }))).toBeNull();
		expect(next(event(-2, { end_ms: NOW - MINUTE }))).toBeNull();
	});
});

describe("the link to join", () => {
	const link = (meeting_url: string | null, location: string | null = null) =>
		meetingLink({ meeting_url, location });

	test("only https, and never hiding its site", () => {
		expect(link("https://meet.google.com/abc")).toBe("https://meet.google.com/abc");
		for (const bad of [
			"http://meet.google.com/abc",
			"javascript:alert(1)",
			"file:///C:/Windows/System32/calc.exe",
			"zoommtg://zoom.us/join",
			"https://meet.google.com@evil.example/abc",
			"nada",
			""
		])
			expect(link(bad)).toBeNull();
	});
	test("from the place, only the known services", () => {
		expect(link(null, "Sala 2 o https://empresa.zoom.us/j/123?pwd=a")).toBe(
			"https://empresa.zoom.us/j/123?pwd=a"
		);
		expect(link(null, "https://zoom.us.evil.example/j/1")).toBeNull();
		expect(link(null, "https://evilzoom.us/j/1")).toBeNull();
		expect(link(null, "Sala 2")).toBeNull();
	});
});
