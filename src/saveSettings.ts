import { invoke } from "@tauri-apps/api/core";

/**
 * Saves several settings in a single write. Where the backend cannot take them
 * together they go one by one, in order: the caller leaves for the end the one
 * that has to find the rest in place.
 */
export async function saveSettings(entries: Record<string, string>): Promise<void> {
	try {
		await invoke("save_settings_batch", { entries });
	} catch {
		for (const [key, value] of Object.entries(entries))
			await invoke("save_setting", { key, value });
	}
}
