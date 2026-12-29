import { describe, expect, test } from "bun:test";
import {
	LAUNCH_ANIMS,
	isMinimized,
	launchMotion,
	noteTitles,
	parseLaunchAnim,
	parseSeparators,
	titlePercent,
	transferOwner,
	windowButtons,
	type TitleProgress
} from "../src/components/DockAppItem";
import type { AppInfo } from "../src/dockApps";

const app = (name: string, path: string, windows: [number, string][] = []): AppInfo => ({
	name,
	path,
	icon: null,
	is_running: windows.length > 0,
	hwnd: windows[0]?.[0],
	all_hwnds: windows
});

describe("one button for each window", () => {
	const notes = app("Notes", "C:/notes.exe", [
		[30, "Shopping"],
		[10, "Trip"]
	]);
	test("together, it is the program as always", () => {
		expect(windowButtons(notes, "notes", false)).toEqual([{ id: "notes", app: notes, more: false }]);
	});
	test("apart, they stay in the order they were opened, and the first is the program's", () => {
		const own = windowButtons(notes, "notes", true);
		expect(own.map(({ id, more }) => [id, more])).toEqual([
			["notes", false],
			["notes#30", true]
		]);
		expect(own.map(({ app }) => app.all_hwnds)).toEqual([[[10, "Trip"]], [[30, "Shopping"]]]);
		expect(own[1].app.hwnd).toBe(30);
	});
	test("closed or in the background it is still one", () => {
		expect(windowButtons(app("Notes", "n"), "n", true)).toHaveLength(1);
		expect(windowButtons({ ...notes, is_background: true }, "n", true)).toHaveLength(1);
	});
});

describe("minimized", () => {
	test("only when all of its windows are", () => {
		const two = app("A", "a", [
			[1, ""],
			[2, ""]
		]);
		expect(isMinimized({ ...two, minimized_hwnds: [1] })).toBe(false);
		expect(isMinimized({ ...two, minimized_hwnds: [2, 1] })).toBe(true);
		expect(isMinimized(two)).toBe(false);
		expect(isMinimized({ ...app("A", "a"), minimized_hwnds: [] })).toBe(false);
	});
});

describe("separators", () => {
	test("what is not a list of ids is none", () => {
		expect(parseSeparators('["a","group:1"]')).toEqual(["a", "group:1"]);
		for (const wrong of ["", "{", "3", '{"a":1}', null]) expect(parseSeparators(wrong)).toEqual([]);
		expect(parseSeparators('["a",2,null]')).toEqual(["a"]);
	});
});

describe("progress in the titles", () => {
	test("reads a percentage and nothing else", () => {
		expect(titlePercent("45% - file.zip")).toBe(45);
		expect(titlePercent("Copying (7 %)")).toBe(7);
		expect(titlePercent("12.5% complete")).toBe(12);
		expect(titlePercent("Report 2026")).toBeNull();
		expect(titlePercent("250% bigger")).toBeNull();
	});
	test("counts once it goes up: an offer stays where it is", () => {
		const seen = new Map<number, TitleProgress>();
		noteTitles(seen, [
			[1, "10% - a.zip"],
			[2, "50% off today"]
		]);
		expect(seen.get(1)?.moves).toBe(false);
		noteTitles(seen, [
			[1, "12% - a.zip"],
			[2, "50% off today"]
		]);
		expect(seen.get(1)).toMatchObject({ percent: 12, moves: true });
		expect(seen.get(2)?.moves).toBe(false);
		noteTitles(seen, [[1, "12% - a.zip"]]);
		expect(seen.get(1)?.moves).toBe(true);
		expect(seen.has(2)).toBe(false);
		// Another file, or the end.
		noteTitles(seen, [[1, "40% - b.zip"]]);
		expect(seen.get(1)?.moves).toBe(false);
		noteTitles(seen, [[1, "100% - b.zip"]]);
		expect(seen.has(1)).toBe(false);
	});
});

describe("whose transfer it is", () => {
	const chrome = { ...app("Google Chrome", "C:/chrome.exe", [[1, ""]]), executable: "chrome.exe" };
	const web = { ...app("WhatsApp", "C:/chrome.exe", [[2, ""]]), executable: "chrome.exe" };
	const firefox = { ...app("Firefox", "C:/firefox.exe", [[3, ""]]), executable: "firefox.exe" };
	const explorer = { ...app("Explorer", "C:/explorer.exe", [[4, ""]]), executable: "explorer.exe" };
	const apps = [web, chrome, firefox, explorer];
	test("the file says which browser, and the copies are the Explorer's", () => {
		expect(transferOwner({ id: "a.zip.crdownload", kind: "download" }, apps)).toBe(chrome);
		expect(transferOwner({ id: "a.zip.part", kind: "download" }, apps)).toBe(firefox);
		expect(transferOwner({ id: "copy-1", kind: "copy" }, apps)).toBe(explorer);
		expect(transferOwner({ id: "a.part", kind: "download" }, [chrome])).toBeUndefined();
	});
});

describe("while a program opens", () => {
	test("only transforms and opacity, and without motion only opacity", () => {
		const allowed = ["transform", "opacity", "offset", "easing"];
		for (const anim of LAUNCH_ANIMS) {
			for (const frame of launchMotion(anim, "bottom", false).frames)
				expect(Object.keys(frame).filter((key) => !allowed.includes(key))).toEqual([]);
			for (const frame of launchMotion(anim, "bottom", true).frames)
				expect(Object.keys(frame)).toEqual(["opacity"]);
		}
	});
	test("it hops away from its edge of the screen", () => {
		const top = (side: "bottom" | "left" | "right") =>
			launchMotion("spring-hop", side, false).frames[1].transform;
		expect([top("bottom"), top("left"), top("right")]).toEqual([
			"translateY(-13px)",
			"translateX(13px)",
			"translateX(-13px)"
		]);
		expect(parseLaunchAnim("sparkles")).toBe("spring-hop");
		expect(parseLaunchAnim("levitate")).toBe("levitate");
	});
});
