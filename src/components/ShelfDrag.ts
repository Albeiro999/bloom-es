import { startDrag } from "@crabnebula/tauri-plugin-drag";
import { invoke } from "@tauri-apps/api/core";

/** Drags a file out to another program, with `picture` under the pointer. The drag only takes
 * `data:` ones: the backend turns its own addresses into one. */
export async function dragOut(path: string, picture: string) {
	const icon = picture.startsWith("data:")
		? picture
		: await invoke<string | null>("asset_data_url", { url: picture }).catch(() => null);
	return startDrag({ item: [path], icon: icon ?? picture });
}
