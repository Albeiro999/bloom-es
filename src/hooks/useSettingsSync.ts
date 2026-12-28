import { useEffect, useRef } from "react";
import { subscribeSetting } from "./settingsBus";

type SettingSetter = (value: any) => void;
// `raw` hands `set` the value as the backend sent it, unconverted, for a
// setting the frontend must read exactly as Rust does.
type SettingHandler = SettingSetter | { set: SettingSetter; defaultValue: unknown; raw?: boolean };

function convertSettingValue(value: any): any {
	if (value === "true") return true;
	if (value === "false") return false;
	if (typeof value === "string" && value.trim() !== "" && !isNaN(Number(value)))
		return Number(value);
	return value;
}

let removedKeyReloadTimer: number | undefined;

/**
 * A removed key (value null) means "back to the default", but a plain handler
 * does not know its default. Reload the window once, after the burst of
 * events, so it starts again from the defaults.
 */
function scheduleReloadForRemovedKey() {
	window.clearTimeout(removedKeyReloadTimer);
	removedKeyReloadTimer = window.setTimeout(() => location.reload(), 300);
}

/**
 * Keeps state in step with the settings, whoever changes them. The window
 * listens once (settingsBus.ts) and tells each hook only about its own keys.
 *
 * Values may pass through String() conversion in the frontend, producing
 * "true"/"false" strings — the hook auto-converts these to booleans.
 *
 * Uses a ref for handlers so they are registered once (not re-registered
 * on every render when a new object literal is passed). The keys must not
 * change unless `deps` does.
 *
 * @param handlers - Map of bloom-prefixed keys to setters, optionally with a default for removed keys
 * @param deps - Optional additional dependency array
 */
export function useSettingsSync(
	handlers: Record<string, SettingHandler>,
	deps?: React.DependencyList
) {
	const handlersRef = useRef(handlers);
	handlersRef.current = handlers;

	useEffect(() => {
		const stops = Object.keys(handlersRef.current).map((key) =>
			subscribeSetting(key, (value) => {
				const handler = handlersRef.current[key];
				if (typeof handler === "function") {
					if (value != null) handler(convertSettingValue(value));
					else scheduleReloadForRemovedKey();
				} else if (handler) {
					const next = value ?? handler.defaultValue;
					handler.set(handler.raw ? next : convertSettingValue(next));
				}
			})
		);
		return () => stops.forEach((stop) => stop());
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, deps ?? []);
}
