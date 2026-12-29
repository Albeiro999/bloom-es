import { useCallback, useSyncExternalStore } from "react";
import { saveSettings } from "../saveSettings";
import { subscribeSetting } from "./settingsBus";
import { mirrorSetting } from "./settingsEvents";

/**
 * Settings read one by one: a component is drawn again only when the ones it asked for
 * change, whoever changes them (this window, another one or settings.json).
 */

/** Chosen in this window and not saved yet: newer than the mirror. */
const unsaved = new Map<string, string>();
const listeners = new Map<string, Set<() => void>>();

const tell = (key: string) => [...(listeners.get(key) ?? [])].forEach((listener) => listener());

/** What a setting is worth now; null when it was never saved. */
export const settingNow = (key: string): string | null =>
	unsaved.get(key) ?? localStorage.getItem(key);

/** Calls `listener` when that setting changes, until the returned function is called. */
export function subscribeSettingNow(key: string, listener: () => void): () => void {
	let own = listeners.get(key);
	if (!own) listeners.set(key, (own = new Set()));
	own.add(listener);
	const stop = subscribeSetting(key, listener);
	return () => {
		own.delete(listener);
		stop();
	};
}

/** To call once those settings are in the mirror, or will not be. */
export function settleSettings(entries: Record<string, string | null>) {
	for (const [key, value] of Object.entries(entries)) {
		// Another one may have been chosen meanwhile.
		if (unsaved.get(key) === value) unsaved.delete(key);
		tell(key);
	}
}

/** Keeps settings and then settles them. `false`: they could not be kept.
 * `moving`: they come from a slider, with more on the way. */
export type SettingWriter = (entries: Record<string, string>, moving: boolean) => Promise<boolean>;

const plainWriter: SettingWriter = async (entries) => {
	await saveSettings(entries);
	for (const [key, value] of Object.entries(entries)) mirrorSetting(key, value);
	settleSettings(entries);
	return true;
};
let writer = plainWriter;

/** The Settings window has a queue, with Ctrl+Z and the profile in effect: what is saved
 * from here goes through it while it is connected. */
export function connectSettingWriter(own: SettingWriter): () => void {
	writer = own;
	return () => {
		if (writer === own) writer = plainWriter;
	};
}

/** Shows the values at once and saves them in one go; if that fails, the ones before come back. */
export async function setSettingValues(
	entries: Record<string, string>,
	moving = false
): Promise<boolean> {
	for (const [key, value] of Object.entries(entries)) {
		unsaved.set(key, value);
		tell(key);
	}
	const kept = await writer(entries, moving).catch((error) => {
		console.error(`Could not save ${Object.keys(entries).join(", ")}:`, error);
		return false;
	});
	if (!kept) settleSettings(entries);
	return kept;
}

export const setSettingValue = (
	key: string,
	value: string | number | boolean,
	moving = false
): Promise<boolean> => setSettingValues({ [key]: String(value) }, moving);

/** Something worked out from several settings. `read` has to give a plain value. */
export function useSettingsRead<T extends string | number | boolean | null>(
	keys: readonly string[],
	read: () => T
): T {
	const names = keys.join();
	const subscribe = useCallback(
		(listener: () => void) => {
			const stops = names
				.split(",")
				.filter(Boolean)
				.map((key) => subscribeSettingNow(key, listener));
			return () => stops.forEach((stop) => stop());
		},
		[names]
	);
	return useSyncExternalStore(subscribe, read);
}

export const useSettingValue = (key: string, defaultValue: string): string =>
	useSettingsRead([key], () => settingNow(key) ?? defaultValue);

export const useSettingBool = (key: string, defaultValue: boolean): boolean =>
	useSettingValue(key, String(defaultValue)) === "true";

export function useSettingNumber(key: string, defaultValue: number): number {
	const value = parseFloat(useSettingValue(key, String(defaultValue)));
	return Number.isNaN(value) ? defaultValue : value;
}
