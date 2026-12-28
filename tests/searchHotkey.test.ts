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
const { claimSearchHotkey } = await import("../src/searchHotkey");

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
