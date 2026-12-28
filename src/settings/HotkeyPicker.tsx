import { useState } from "react";
import { t } from "../i18n";
import { hotkeyOf } from "../searchHotkey";
import { hotkeyLabel, SEARCH_HOTKEYS } from "./types";

/** The shortcuts on offer, or any other one, taken from the keys as they are pressed. */
export function HotkeyPicker({
	value,
	invalid,
	onChange
}: {
	value: string;
	invalid: boolean;
	onChange: (hotkey: string) => void;
}) {
	const [recording, setRecording] = useState(false);
	if (recording) {
		return (
			<button
				type="button"
				className="settings-input"
				autoFocus
				onBlur={() => setRecording(false)}
				onKeyDown={(e) => {
					const bare = !e.ctrlKey && !e.altKey && !e.metaKey;
					// Tab on its own still leaves the button.
					if (e.key === "Tab" && bare) return;
					e.preventDefault();
					e.stopPropagation();
					if (e.key === "Escape" && bare) return setRecording(false);
					const hotkey = hotkeyOf(e);
					if (!hotkey) return;
					setRecording(false);
					onChange(hotkey);
				}}
			>
				{t("settings.plus.search.recording")}
			</button>
		);
	}
	const hotkeys: string[] = [...SEARCH_HOTKEYS];
	if (!hotkeys.includes(value)) hotkeys.push(value);
	return (
		<select
			className="settings-select"
			value={value}
			aria-invalid={invalid || undefined}
			onChange={(e) => (e.target.value ? onChange(e.target.value) : setRecording(true))}
		>
			{hotkeys.map((hotkey) => (
				<option key={hotkey} value={hotkey}>
					{hotkeyLabel(hotkey)}
				</option>
			))}
			<option value="">{t("settings.plus.search.record")}</option>
		</select>
	);
}
