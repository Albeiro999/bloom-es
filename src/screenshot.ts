import { invoke } from "@tauri-apps/api/core";

/** Takes a screenshot without the Island in it: the backend hides it and waits for the
 * screen to be drawn without it. If it cannot, the time the Island takes to fold. */
export async function startScreenshot() {
	try {
		await invoke("hide_notch_for_capture");
	} catch {
		await new Promise((done) => setTimeout(done, 400));
	}
	await invoke("start_screenshot").catch((e) => console.error("start_screenshot failed:", e));
}
