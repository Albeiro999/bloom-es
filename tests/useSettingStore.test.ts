import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";

// A webview with localStorage, a backend that saves and tells everyone, and as much of a
// page as React needs to draw components that show nothing.
const stored: Record<string, string> = {};
Object.defineProperties(stored, {
	getItem: { value: (key: string) => stored[key] ?? null },
	setItem: { value: (key: string, value: string) => void (stored[key] = value) },
	removeItem: { value: (key: string) => void delete stored[key] }
});
type Listener = (event: { payload: { key: string; value: unknown } }) => void;
const listeners: { event: string; callback: Listener }[] = [];
let broken = false;
const nothing = () => {};
const page = {
	nodeType: 9,
	addEventListener: nothing,
	removeEventListener: nothing,
	createElement: () => ({ setAttribute: nothing, style: {} }),
	documentElement: {},
	activeElement: null
};
const root = () => ({
	nodeType: 1,
	nodeName: "DIV",
	tagName: "DIV",
	ownerDocument: page,
	addEventListener: nothing,
	removeEventListener: nothing
});
const webview = globalThis as Record<string, unknown>;
const before = {
	localStorage: webview.localStorage,
	window: webview.window,
	document: webview.document,
	IS_REACT_ACT_ENVIRONMENT: webview.IS_REACT_ACT_ENVIRONMENT
};
webview.localStorage = stored;
webview.document = page;
webview.IS_REACT_ACT_ENVIRONMENT = true;
webview.window = {
	document: page,
	// Not the top one: React would look for its devtools in a navigator there is not.
	self: {},
	HTMLIFrameElement: class {},
	addEventListener: nothing,
	removeEventListener: nothing,
	__TAURI_INTERNALS__: {
		transformCallback: (callback: Listener) => callback,
		invoke: async (command: string, args: Record<string, unknown>) => {
			if (command === "plugin:event|listen")
				return listeners.push({
					event: args.event as string,
					callback: args.handler as Listener
				});
			await null;
			if (broken) throw new Error("the disk is full");
			for (const [key, value] of Object.entries(args.entries as object)) send(key, value);
		}
	}
};
const send = (key: string, value: unknown) =>
	listeners
		.filter(({ event }) => event === "settings-changed")
		.forEach(({ callback }) => callback({ payload: { key, value } }));

// Another test may have left the bus listening to its own webview, or a pretend one in its
// place: this one gets a bus of its own.
const bus = { ...(await import("../src/hooks/settingsBus?own" as string)) };
mock.module("../src/hooks/settingsBus", () => bus);
delete require.cache[require.resolve("../src/hooks/useSettingStore")];
const { act, createElement, memo } = await import("react");
const { createRoot } = await import("react-dom/client");
const {
	connectSettingWriter,
	setSettingValue,
	settingNow,
	settleSettings,
	subscribeSettingNow,
	useSettingBool,
	useSettingNumber,
	useSettingsRead,
	useSettingValue
} = await import("../src/hooks/useSettingStore");
const { useSteady } = await import("../src/settings/steady");

const LENS = "bloom-dock-lens";
const MODE = "bloom-dock-mode";
const SCALE = "bloom-dock-scale";

beforeEach(() => {
	for (const key of Object.keys(stored)) delete stored[key];
	broken = false;
});
afterAll(() => Object.assign(webview, before));

/** Draws the components, and says how many times each one was. */
async function draw(parts: Record<string, () => unknown>) {
	const drawn: Record<string, unknown[]> = {};
	const components = Object.entries(parts).map(([name, read]) => {
		drawn[name] = [];
		return createElement(
			memo(() => {
				drawn[name].push(read());
				return null;
			}),
			{ key: name }
		);
	});
	const app = createRoot(root() as unknown as Element);
	await act(async () => app.render(components));
	return { drawn, stop: () => act(async () => app.unmount()) };
}

describe("a component is drawn for its own settings", () => {
	test("changing one leaves the others as they were", async () => {
		const { drawn, stop } = await draw({
			lens: () => useSettingBool(LENS, false),
			mode: () => useSettingValue(MODE, "smart"),
			scale: () => useSettingNumber(SCALE, 1)
		});
		expect(drawn).toEqual({ lens: [false], mode: ["smart"], scale: [1] });
		await act(async () => void (await setSettingValue(LENS, true)));
		expect(drawn).toEqual({ lens: [false, true], mode: ["smart"], scale: [1] });
		// From another window, or from settings.json.
		await act(async () => send(SCALE, "1.25"));
		expect(drawn).toEqual({ lens: [false, true], mode: ["smart"], scale: [1, 1.25] });
		await act(async () => send(SCALE, null));
		expect(drawn.scale).toEqual([1, 1.25, 1]);
		await stop();
		await act(async () => send(LENS, "false"));
		expect(drawn.lens).toHaveLength(2);
	});

	test("what depends on several is drawn when its answer changes, and not before", async () => {
		const { drawn, stop } = await draw({
			any: () =>
				useSettingsRead([LENS, MODE], () => settingNow(LENS) === "true" || !!settingNow(MODE))
		});
		await act(async () => void (await setSettingValue(LENS, true)));
		await act(async () => void (await setSettingValue(MODE, "fixed")));
		expect(drawn.any).toEqual([false, true]);
		await stop();
	});
});

describe("saving", () => {
	test("the value is there at once, and in the mirror when it is saved", async () => {
		const saving = setSettingValue(LENS, true);
		expect([settingNow(LENS), stored[LENS]]).toEqual(["true", undefined]);
		expect(await saving).toBe(true);
		expect([settingNow(LENS), stored[LENS]]).toEqual(["true", "true"]);
	});

	test("one that could not be saved goes back", async () => {
		stored[MODE] = "smart";
		broken = true;
		const quiet = console.error;
		console.error = nothing;
		expect(await setSettingValue(MODE, "fixed")).toBe(false);
		console.error = quiet;
		expect(settingNow(MODE)).toBe("smart");
	});

	test("a slider never jumps back to a value on its way", async () => {
		const forget = subscribeSettingNow(SCALE, nothing);
		const asked: [Record<string, string>, boolean][] = [];
		const disconnect = connectSettingWriter(async (entries, moving) => {
			asked.push([entries, moving]);
			return true;
		});
		void setSettingValue(SCALE, 1.1, true);
		void setSettingValue(SCALE, 1.2, true);
		// The first one arrives from the backend with the second one in hand.
		stored[SCALE] = "1.1";
		settleSettings({ [SCALE]: "1.1" });
		expect(settingNow(SCALE)).toBe("1.2");
		stored[SCALE] = "1.2";
		settleSettings({ [SCALE]: "1.2" });
		send(SCALE, "1.4");
		expect(settingNow(SCALE)).toBe("1.4");
		expect(asked).toEqual([
			[{ [SCALE]: "1.1" }, true],
			[{ [SCALE]: "1.2" }, true]
		]);
		disconnect();
		forget();
	});
});

test("an object is the same one while its values are, and its functions do the last thing", async () => {
	const seen: { value: number; ask: () => string }[] = [];
	const Part = ({ value, word }: { value: number; word: string }) => {
		seen.push(useSteady({ value, ask: () => word }));
		return null;
	};
	const app = createRoot(root() as unknown as Element);
	for (const props of [
		{ value: 1, word: "a" },
		{ value: 1, word: "b" },
		{ value: 2, word: "c" }
	])
		await act(async () => app.render(createElement(Part, props)));
	expect(seen[1]).toBe(seen[0]);
	expect(seen[2]).not.toBe(seen[1]);
	expect(seen[2].ask).toBe(seen[0].ask);
	expect(seen[0].ask()).toBe("c");
	await act(async () => app.unmount());
});
