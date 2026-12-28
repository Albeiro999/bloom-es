import { invoke } from "@tauri-apps/api/core";
import { setBootSettings, startSettingsBus } from "./settingsBus";
import { mirrorSetting } from "./settingsEvents";

// Keys that live only in localStorage by design and never in settings.json.
const LOCAL_ONLY_KEYS = new Set([
	"bloom-first-run",
	"bloom-app-version",
	"bloom-timer-last-duration",
	"bloom-announcement-cache",
	"bloom-announcement-cache-at",
	// Notch shelf contents; persisted only when bloom-shelf-persist is on.
	"bloom-shelf-items",
	// Clipboard history of older versions, until App moves it to its encrypted file.
	"bloom-clipboard-history",
	// What the search opened before, to rank it; never leaves this window.
	"bloom-search-history",
	// Legacy name, only read as a fallback for bloom-media-visualizer-enabled.
	"bloom-visualizer-enabled"
]);

const isOurs = (key: string) => key.startsWith("bloom-");

/**
 * localStorage mirrors settings.json, and what a window shows first is read
 * from there. Brings it up to date before the window renders:
 * - What the file has goes in. The mirror can lack it (a restored backup, a
 *   cleared webview): the notes and the reminders would show empty, and then be
 *   saved over the real ones.
 * - What the file no longer has goes out (edited while Bloom was closed, or
 *   dropped by an import). It would keep coming back.
 */
export async function fillMirror() {
	// First, or a change made while the file is read would be missed.
	await startSettingsBus();
	const settings = await invoke<Record<string, unknown> | null>("load_settings").catch(() => null);
	// Not read this time: what is here is all there is to show.
	if (!settings) return;
	setBootSettings(settings);
	const saved = Object.entries(settings).filter(([key]) => isOurs(key));
	// A missing or unreadable settings.json also loads as {}. Then localStorage
	// is still the only copy (installs from before settings.json), so keep it.
	if (!saved.length && !(await invoke<boolean>("settings_file_readable").catch(() => false)))
		return;
	for (const key of Object.keys(localStorage)) {
		if (isOurs(key) && !(key in settings) && !LOCAL_ONLY_KEYS.has(key))
			localStorage.removeItem(key);
	}
	for (const [key, value] of saved) mirrorSetting(key, value);
}
