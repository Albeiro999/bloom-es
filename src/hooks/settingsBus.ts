import type { Event } from "@tauri-apps/api/event";
import { listen } from "../tauriEvent";
import { mirrorSetting } from "./settingsEvents";

type Handler = (value: unknown) => void;

const handlers = new Map<string, Set<Handler>>();
let listening: Promise<unknown> | undefined;
let boot: Record<string, unknown> | null = null;
/** What changed while settings.json was being read: newer than that answer. */
const early = new Map<string, unknown>();

function store(settings: Record<string, unknown>, key: string, value: unknown) {
	if (value == null) delete settings[key];
	else settings[key] = value;
}

function onSetting({ payload: { key, value } }: Event<{ key: string; value: unknown }>) {
	// Before the handlers: they read related settings from both.
	mirrorSetting(key, value);
	if (boot) store(boot, key, value);
	else early.set(key, value);
	const interested = handlers.get(key);
	for (const handler of [...(interested ?? [])]) {
		// An earlier one may have unmounted it.
		if (!interested?.has(handler)) continue;
		try {
			handler(value);
		} catch (error) {
			console.error(`Could not apply ${key}:`, error);
		}
	}
}

/**
 * The only listeners of settings in this window, for as long as it lives:
 * - `settings-changed`: saved by save_setting
 * - `settings-external-changed`: settings.json was edited by hand, or a key removed
 */
export function startSettingsBus(): Promise<unknown> {
	listening ??= Promise.all([
		listen("settings-changed", onSetting),
		listen("settings-external-changed", onSetting)
	]).catch((error) => console.error("Could not listen to the settings:", error));
	return listening;
}

/** Calls `handler` with the value as the backend sent it, until the returned function is called. */
export function subscribeSetting(key: string, handler: Handler): () => void {
	void startSettingsBus();
	let interested = handlers.get(key);
	if (!interested) handlers.set(key, (interested = new Set()));
	interested.add(handler);
	return () => void interested.delete(handler);
}

export function setBootSettings(settings: Record<string, unknown>) {
	const next = { ...settings };
	early.forEach((value, key) => store(next, key, value));
	early.clear();
	boot = next;
}

/**
 * What settings.json has, without asking the backend: read once before the
 * window rendered and kept up to date. Null if it could not be read. The
 * coordinates of the weather are here and never in localStorage.
 */
export function getBootSettings(): Readonly<Record<string, unknown>> | null {
	return boot;
}
