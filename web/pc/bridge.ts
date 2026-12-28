// Runs in each iframe before Bloom does, in the place of Tauri: it passes what the
// program asks its backend on to the page around it (host.ts).
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import type { Host, Label } from "./host";

type TauriInvoke = (command: string, args?: Record<string, unknown>) => Promise<unknown>;

const label = document.documentElement.dataset.window as Label;
const host = (window.parent as unknown as { bloomHost: Host }).bloomHost;

// The words of this window are those of the page around it.
document.documentElement.lang = window.parent.document.documentElement.lang;

mockWindows(label, "main", "dock", "settings");
mockIPC((command, args) => host.call(label, command, args), { shouldMockEvents: true });

// An event sent by one window reaches them all, as in the real program.
const tauri = (window as unknown as { __TAURI_INTERNALS__: { invoke: TauriInvoke } })
	.__TAURI_INTERNALS__;
const own = tauri.invoke;
tauri.invoke = (command, args) => {
	if (command !== "plugin:event|emit") return own(command, args);
	host.emit(args!.event as string, args!.payload);
	return Promise.resolve(null);
};

// The clock shows the hour of the story. Only the date without arguments moves:
// timers and animations keep measuring real time.
const RealDate = Date;
window.Date = new Proxy(RealDate, {
	construct: (Real, args) => new Real(...((args.length ? args : [host.now()]) as [number]))
});

const seconds = new Map<number, () => void>();
const every = window.setInterval.bind(window);
const stop = window.clearInterval.bind(window);
window.setInterval = ((run: () => void, ms?: number) => {
	const id = every(run, ms);
	if (ms === 1000) seconds.set(id, run);
	return id;
}) as typeof window.setInterval;
window.clearInterval = ((id?: number) => {
	seconds.delete(id!);
	stop(id);
}) as typeof window.clearInterval;

// Nothing leaves the page: the weather and the lyrics are made up.
window.fetch = async (request) => {
	const body = host.answer(String(request instanceof Request ? request.url : request));
	return body === null ? Response.error() : new Response(JSON.stringify(body));
};

// The battery is the pretend computer's too: the Island would tell about the visitor's.
Object.defineProperty(navigator, "getBattery", {
	value: async () => {
		const battery = await host.call(label, "get_battery_details", {});
		const { percent, charging } = battery as { percent: number; charging: boolean };
		return Object.assign(new EventTarget(), { level: percent / 100, charging });
	}
});

// Safari does not have these two.
window.requestIdleCallback ??= (run) => window.setTimeout(run, 30);
window.cancelIdleCallback ??= (id) => clearTimeout(id);

host.join(label, {
	deliver: (event, payload) => void own("plugin:event|emit", { event, payload }),
	tick: () => {
		for (const run of seconds.values()) run();
	}
});
addEventListener("load", () => host.ready(label));
