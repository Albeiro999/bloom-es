import { describe, expect, test } from "bun:test";
import { CLIPBOARD_MAX_ENTRIES } from "../src/clipboardHistory";
import {
	MAX_IMAGES,
	clipId,
	pushImage,
	pushText,
	readClips,
	removeClip,
	restoreClips,
	shownClips,
	togglePin,
	type RichClip
} from "../src/components/ClipboardPanel.history";

const image = (path: string) => ({
	path,
	width: 2,
	height: 1,
	thumbnail: "data:,"
});
const ids = (list: RichClip[]) => list.map(clipId);

describe("island clipboard", () => {
	test("pinned clips don't count for the limits", () => {
		let list = togglePin(pushText([], "keep", 0), "t:keep");
		list = togglePin(pushImage(list, image("keep"), 0), "i:keep");
		for (let i = 0; i < 40; i++) {
			list = pushImage(pushText(list, `n${i}`, i), image(`p${i}`), i);
		}
		expect(list.length).toBe(CLIPBOARD_MAX_ENTRIES + MAX_IMAGES + 2);
		expect(ids(list)).toContain("t:keep");
		expect(ids(list)).toContain("i:keep");
	});

	test("a repeated one moves up and stays pinned", () => {
		let list = togglePin(pushText(pushText([], "a", 1), "b", 2), "t:a");
		list = pushText(list, "a", 3);
		expect(ids(list)).toEqual(["t:a", "t:b"]);
		expect(list[0].pinned).toBe(true);
		expect(pushText(list, "  ")).toBe(list);
	});

	test("restoring puts back under what is newer, once", () => {
		const before = pushText(pushText([], "a", 1), "b", 2);
		const now = pushText(removeClip(before, "t:a"), "c", 3);
		expect(ids(restoreClips(now, before))).toEqual(["t:c", "t:b", "t:a"]);
		const pinned = togglePin(removeClip(before, "t:a"), "t:b");
		expect(restoreClips(pinned, before)).toEqual(togglePin(before, "t:b"));
	});

	test("shows pinned first, filtered and searched", () => {
		let list = pushImage(pushText(pushText([], "árbol", 1), "casa", 2), image("x"), 3);
		list = togglePin(list, "t:árbol");
		expect(ids(shownClips(list, "", "all"))).toEqual(["t:árbol", "i:x", "t:casa"]);
		expect(ids(shownClips(list, "", "images"))).toEqual(["i:x"]);
		expect(ids(shownClips(list, "", "texts"))).toEqual(["t:árbol", "t:casa"]);
		expect(ids(shownClips(list, "arbol", "all"))).toEqual(["t:árbol"]);
	});

	test("reads only what is sound", () => {
		expect(readClips("x")).toEqual([]);
		const read = readClips([
			null,
			5,
			{},
			{ text: " " },
			{ text: "a", image: image("x") },
			{ image: { path: "y" } },
			{ text: "a", image: null, at: 1, pinned: true },
			{ text: "a", at: 2, pinned: false },
			{ text: null, image: image("x"), at: "no" }
		]);
		expect(read).toEqual([
			{ text: "a", at: 1, pinned: true },
			{ image: image("x"), at: 0, pinned: false }
		]);
	});
});
