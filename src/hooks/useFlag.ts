import { useState } from "react";
import { useSettingsSync } from "./useSettingsSync";

/** An on/off setting, kept in step with the Settings window. */
export function useFlag(key: string, fallback = false): boolean {
	const [on, setOn] = useState(() => (localStorage.getItem(key) ?? String(fallback)) === "true");
	useSettingsSync({
		[key]: { set: (value: unknown) => setOn(String(value) === "true"), defaultValue: fallback }
	});
	return on;
}
