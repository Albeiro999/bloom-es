import { describe, expect, test } from "bun:test";
import {
	hear,
	liftsOff,
	parseDockScale,
	restorePin,
	soundOf,
	type AudioMeter
} from "../src/components/DockAppItem";

describe("dock scale", () => {
	test("goes from half to double, and what is not a number is 1", () => {
		expect(parseDockScale("1")).toBe(1);
		expect(parseDockScale("1.25")).toBe(1.25);
		expect(parseDockScale(1.5)).toBe(1.5);
		expect(parseDockScale("0.1")).toBe(0.5);
		expect(parseDockScale("9")).toBe(2);
		for (const wrong of [null, undefined, "", "big", Number.NaN, "Infinity"])
			expect(parseDockScale(wrong)).toBe(1);
	});
});

describe("dragging an icon out", () => {
	test("needs more than 70 px up", () => {
		expect(liftsOff(false, { x: 0, y: -70 })).toBe(false);
		expect(liftsOff(false, { x: 0, y: -71 })).toBe(true);
		expect(liftsOff(false, { x: 0, y: 200 })).toBe(false);
	});
	test("once out, it takes 12 px less to stay out", () => {
		expect(liftsOff(true, { x: 0, y: -60 })).toBe(true);
		expect(liftsOff(true, { x: 0, y: -58 })).toBe(false);
	});
	test("going along the bar never takes it out", () => {
		expect(liftsOff(false, { x: 300, y: -90 })).toBe(false);
		expect(liftsOff(false, { x: -90, y: -90 })).toBe(false);
		expect(liftsOff(true, { x: -300, y: -90 })).toBe(false);
		expect(liftsOff(false, { x: 60, y: -90 })).toBe(true);
	});
});

describe("undoing", () => {
	const keyOf = (pin: { id: string }) => pin.id;
	const [a, b, c, d] = ["a", "b", "c", "d"].map((id) => ({ id }));
	const before = [a, b, c];
	test("puts the pin back in its exact place", () => {
		expect(restorePin([b, c], before, a, keyOf)).toEqual([a, b, c]);
		expect(restorePin([a, c], before, b, keyOf)).toEqual([a, b, c]);
		expect(restorePin([a, b], before, c, keyOf)).toEqual([a, b, c]);
		expect(restorePin([], [a], a, keyOf)).toEqual([a]);
	});
	test("with other changes meanwhile, it goes after the nearest one left", () => {
		expect(restorePin([a, d], before, c, keyOf)).toEqual([a, c, d]);
		expect(restorePin([d], before, c, keyOf)).toEqual([c, d]);
	});
	test("never puts it twice", () => {
		expect(restorePin([c, a, b], before, b, keyOf)).toEqual([c, a, b]);
	});
});

describe("sound of a program", () => {
	const spotify = { path: "C:\\Apps\\Spotify\\Spotify.exe", executable: "Spotify.exe" };
	const meter = (
		pid: number,
		peak: number,
		muted = false,
		exe = "c:\\apps\\spotify\\SPOTIFY.EXE"
	) => ({ pid, exe, peak, muted }) satisfies AudioMeter;

	test("is matched by its path, whatever the case, and with all its processes", () => {
		const heard = new Map<number, number>();
		const meters = [meter(1, 0.5), meter(2, 0), meter(3, 0.9, false, "D:\\Other\\Spotify.exe")];
		hear(heard, meters, 1000);
		expect(soundOf(spotify, meters, heard, 1000)).toEqual({ muted: false, pids: [1, 2] });
		expect(soundOf({ path: "C:\\Apps\\vlc.exe" }, meters, heard, 1000)).toBe(null);
		// A pin made from a shortcut is known by its window's program.
		const pin = { path: "C:\\Menu\\Spotify.lnk", icon_path: spotify.path };
		expect(soundOf(pin, meters, heard, 1000)?.pids).toEqual([1, 2]);
	});
	test("a process Windows does not name is nobody's", () => {
		const meters = [meter(1, 0.5, false, "")];
		expect(soundOf(spotify, meters, new Map([[1, 0]]), 0)).toBe(null);
	});
	test("a short silence does not take the badge away, a long one does", () => {
		const heard = new Map<number, number>();
		hear(heard, [meter(1, 0.5)], 1000);
		hear(heard, [meter(1, 0.005)], 2500);
		expect(soundOf(spotify, [meter(1, 0.005)], heard, 2500)).not.toBe(null);
		expect(soundOf(spotify, [meter(1, 0)], heard, 3000)).toBe(null);
	});
	test("muted shows without sound, and only when all of it is", () => {
		expect(soundOf(spotify, [meter(1, 0, true)], new Map(), 0)).toEqual({ muted: true, pids: [1] });
		expect(soundOf(spotify, [meter(1, 0, true), meter(2, 0)], new Map(), 0)).toBe(null);
	});
	test("forgets the processes that ended", () => {
		const heard = new Map([[7, 0]]);
		hear(heard, [meter(1, 0.5)], 10);
		expect([...heard]).toEqual([[1, 10]]);
	});
});
