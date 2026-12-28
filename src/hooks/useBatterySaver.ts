import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "../tauriEvent";
import { useFlag } from "./useFlag";

/** Whether Bloom should take it easy: Windows is saving battery and the setting allows it. */
export function useBatterySaver(): boolean {
	const auto = useFlag("bloom-battery-saver-auto", true);
	const [active, setActive] = useState(false);
	useEffect(() => {
		let heard = false;
		const unlisten = listen<{ active: boolean }>("battery-saver-changed", ({ payload }) => {
			heard = true;
			setActive(payload.active);
		});
		invoke<boolean>("get_battery_saver_active")
			.then((now) => {
				if (!heard) setActive(now === true);
			})
			.catch(() => {});
		return () => {
			void unlisten.then((stop) => stop());
		};
	}, []);

	const saving = active && auto;
	useEffect(() => {
		if (saving) document.documentElement.dataset.batterySaver = "true";
		else delete document.documentElement.dataset.batterySaver;
	}, [saving]);
	return saving;
}
