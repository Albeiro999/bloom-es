import { afterAll, expect, test } from "bun:test";

// A webview with localStorage and the events of the backend, sent by hand.
const stored: Record<string, string> = {};
Object.defineProperties(stored, {
	setItem: { value: (key: string, value: string) => void (stored[key] = value) },
	removeItem: { value: (key: string) => void delete stored[key] }
});
type Listener = (event: { payload: { key: string; value: unknown } }) => void;
const listeners: { event: string; callback: Listener }[] = [];
const asked: string[] = [];
let whileReading = () => {};
const webview = globalThis as Record<string, unknown>;
const before = { localStorage: webview.localStorage, window: webview.window };
webview.localStorage = stored;
webview.window = {
	__TAURI_INTERNALS__: {
		transformCallback: (callback: Listener) => callback,
		invoke: async (command: string, args: { event: string; handler: Listener }) => {
			asked.push(command);
			if (command === "plugin:event|listen")
				return listeners.push({ event: args.event, callback: args.handler });
			whileReading();
			return { "bloom-scale": "1.0", "bloom-weather-lat": "-17.4", "bloom-gone": "x" };
		}
	}
};
const { fillMirror } = await import("../src/hooks/settingsMirror");
const { getBootSettings, subscribeSetting } = await import("../src/hooks/settingsBus");

const send = (key: string, value: unknown, event = "settings-changed") =>
	listeners
		.filter((listener) => listener.event === event)
		.forEach(({ callback }) => callback({ payload: { key, value } }));

afterAll(() => Object.assign(webview, before));

test("one read and one pair of listeners, however many ask", async () => {
	whileReading = () => {
		send("bloom-scale", "1.3");
		send("bloom-gone", null, "settings-external-changed");
	};
	await fillMirror();
	const stops = [1, 2, 3].map(() => subscribeSetting("bloom-scale", () => {}));
	stops.forEach((stop) => stop());
	expect(asked).toEqual(["plugin:event|listen", "plugin:event|listen", "load_settings"]);
});

test("what changed while the file was read wins over what was read", () => {
	expect(getBootSettings()).toEqual({ "bloom-scale": "1.3", "bloom-weather-lat": "-17.4" });
});

test("the coordinates stay in memory only", () => {
	send("bloom-weather-lat", "-16.5");
	expect(getBootSettings()?.["bloom-weather-lat"]).toBe("-16.5");
	expect(stored).not.toHaveProperty("bloom-weather-lat");
});

test("a handler hears its own key, once both copies have the value", () => {
	const heard: unknown[] = [];
	const stop = subscribeSetting("bloom-scale", (value) =>
		heard.push([value, stored["bloom-scale"], getBootSettings()?.["bloom-scale"]])
	);
	send("bloom-dock-mode", "fixed");
	send("bloom-scale", "0.9", "settings-external-changed");
	send("bloom-scale", null);
	stop();
	send("bloom-scale", "1.1");
	expect(heard).toEqual([
		["0.9", "0.9", "0.9"],
		[null, undefined, undefined]
	]);
});

test("one unmounted by another is not called, and a failure stops nobody", () => {
	const heard: string[] = [];
	const quiet = console.error;
	console.error = () => {};
	const stops = [
		subscribeSetting("bloom-dock-lens", () => stops[1]()),
		subscribeSetting("bloom-dock-lens", () => heard.push("unmounted")),
		subscribeSetting("bloom-dock-lens", () => {
			throw new Error("broken");
		}),
		subscribeSetting("bloom-dock-lens", () => heard.push("last"))
	];
	send("bloom-dock-lens", "true");
	console.error = quiet;
	expect(heard).toEqual(["last"]);
});
