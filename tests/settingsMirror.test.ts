import { afterAll, beforeEach, expect, test } from "bun:test";

// The two pieces of the webview this module touches.
const stored: Record<string, string> = {};
Object.defineProperties(stored, {
	setItem: { value: (key: string, value: string) => void (stored[key] = value) },
	removeItem: { value: (key: string) => void delete stored[key] }
});
let saved: Record<string, unknown> | null = {};
let readable = true;
const webview = globalThis as Record<string, unknown>;
const before = { localStorage: webview.localStorage, window: webview.window };
webview.localStorage = stored;
webview.window = {
	__TAURI_INTERNALS__: {
		transformCallback: () => 1,
		invoke: async (command: string) => {
			if (command.startsWith("plugin:event")) return 1;
			if (command === "settings_file_readable") return readable;
			if (!saved) throw new Error("no answer");
			return saved;
		}
	}
};
const { fillMirror } = await import("../src/hooks/settingsMirror");

beforeEach(() => {
	for (const key of Object.keys(stored)) delete stored[key];
	readable = true;
});
afterAll(() => Object.assign(webview, before));

test("what settings.json has is in the mirror before anything renders", async () => {
	stored["bloom-notes-text"] = "old";
	saved = { "bloom-notes-text": "the real one", "bloom-dock-lens": true, other: "x" };
	await fillMirror();
	expect(stored).toEqual({ "bloom-notes-text": "the real one", "bloom-dock-lens": "true" });
});

test("what it no longer has goes, except what never was there", async () => {
	Object.assign(stored, { "bloom-dock-lens": "true", "bloom-app-version": "4.0.0", other: "x" });
	saved = { "bloom-scale": "1.3" };
	await fillMirror();
	expect(stored).toEqual({ "bloom-app-version": "4.0.0", other: "x", "bloom-scale": "1.3" });
	saved = {};
	await fillMirror();
	expect(stored).toEqual({ "bloom-app-version": "4.0.0", other: "x" });
});

test("an answer that does not come leaves everything as it was", async () => {
	stored["bloom-notes-text"] = "typed today";
	saved = null;
	await fillMirror();
	expect(stored).toEqual({ "bloom-notes-text": "typed today" });
});

test("while the file cannot be read, the mirror is the only copy", async () => {
	stored["bloom-notes-text"] = "the only copy";
	readable = false;
	for (saved of [{}, null]) {
		await fillMirror();
		expect(stored).toEqual({ "bloom-notes-text": "the only copy" });
	}
});
