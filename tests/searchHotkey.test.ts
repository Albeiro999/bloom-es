import { afterAll, beforeEach, expect, test } from "bun:test";

// The saved shortcut and the ones that other programs have, as Windows sees them.
let saved = "";
let taken: string[] = [];
const webview = globalThis as Record<string, unknown>;
const windowBefore = webview.window;
webview.window = {
	__TAURI_INTERNALS__: {
		invoke: async (command: string, args: { value: string }) => {
			if (command === "save_setting") saved = args.value;
			else if (taken.includes(saved)) throw "in-use";
		}
	}
};
const { claimSearchHotkey, hotkeyClash, hotkeyOf, isHotkey } = await import("../src/searchHotkey");

beforeEach(() => {
	saved = "alt+space";
	taken = [];
});
afterAll(() => {
	webview.window = windowBefore;
});

test("a free shortcut stays as it is", async () => {
	expect(await claimSearchHotkey("alt+space")).toBe("alt+space");
	expect(saved).toBe("alt+space");
});

test("one that another program has gives way to the first free one", async () => {
	taken = ["alt+space", "ctrl+alt+space"];
	expect(await claimSearchHotkey("alt+space")).toBe("win+alt+space");
	expect(saved).toBe("win+alt+space");
});

test("with none free, the chosen one stays and the failure is told", async () => {
	taken = ["alt+space", "ctrl+alt+space", "win+alt+space", "ctrl+shift+space"];
	await expect(claimSearchHotkey("alt+space")).rejects.toBe("in-use");
	expect(saved).toBe("alt+space");
});

const keys = (keyCode: number, held = "") => ({
	keyCode,
	ctrlKey: held.includes("c"),
	altKey: held.includes("a"),
	shiftKey: held.includes("s"),
	metaKey: held.includes("w")
});

test("takes a shortcut from the keys that are down", () => {
	expect(hotkeyOf(keys(75, "ca"))).toBe("ctrl+alt+k");
	expect(hotkeyOf(keys(116, "sw"))).toBe("shift+win+f5");
	expect(hotkeyOf(keys(32, "a"))).toBe("alt+space");
	// Only held keys, only Shift, nothing held, and a key that is not one of them.
	for (const pressed of [keys(17, "c"), keys(75, "s"), keys(75), keys(13, "c")])
		expect(hotkeyOf(pressed)).toBeNull();
});

test("knows what is a shortcut and what else it does", () => {
	expect(["alt+space", "ctrl+shift+9", "win+tab"].every(isHotkey)).toBe(true);
	expect(["", "shift+a", "ctrl+", "ctrl+f13", "alt+ñ", "k"].some(isHotkey)).toBe(false);
	expect(hotkeyClash("ctrl+alt+e")).toBe("altGr");
	expect(hotkeyClash("ctrl+space")).toBe("ime");
	expect(hotkeyClash("alt+space")).toBeNull();
});
