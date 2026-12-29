import { useId, useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { EyeOff, X } from "lucide-react";
import type { AppInfo } from "../dockApps";
import { t } from "../i18n";
import { programName } from "./lists";
import { OwnRow, useStoredNames, useStoredOn } from "./storeControls";

/** The programs whose use of the camera and the microphone is not told. */
export function PrivacyIgnored() {
	const [ignored, save] = useStoredNames("bloom-privacy-ignored");
	const [text, setText] = useState("");
	const [open, setOpen] = useState<string[]>([]);
	const listId = useId();
	const dot = useStoredOn("bloom-privacy-indicator");
	const calls = useStoredOn("bloom-call-indicator");
	/** The ones that are open, to choose from. */
	const suggest = () =>
		invoke<AppInfo[] | null>("get_active_windows").then(
			(apps) =>
				setOpen([...new Set((apps ?? []).map((app) => programName(app.executable || app.path)))]),
			() => {}
		);

	const add = (e: FormEvent) => {
		e.preventDefault();
		const name = programName(text);
		if (!name) return;
		void save([...new Set([...ignored, name])]);
		setText("");
	};
	return (
		<OwnRow
			previewId="privacy-ignored"
			icon={EyeOff}
			{...(dot || calls ? undefined : { desc: t("settings5b.ignored.needs") })}
			on={dot || calls}
			more={
				<>
					{ignored.length > 0 && (
						<div className="setting-block group-selected-chips">
							{ignored.map((name) => (
								<span key={name} className="folder-chip">
									{name}
									<button
										type="button"
										className="extra-folder-remove"
										aria-label={t("settings5b.ignored.remove", { name })}
										title={t("settings5b.ignored.remove", { name })}
										onClick={() => void save(ignored.filter((other) => other !== name))}
									>
										<X size={12} strokeWidth={2} aria-hidden="true" />
									</button>
								</span>
							))}
						</div>
					)}
					<form className="setting-block" onSubmit={add}>
						<input
							type="text"
							className="settings-input"
							list={listId}
							autoComplete="off"
							spellCheck={false}
							placeholder={t("settings5b.ignored.program")}
							aria-label={t("settings5b.ignored.program")}
							value={text}
							onFocus={() => void suggest()}
							onChange={(e) => setText(e.target.value)}
						/>
						<datalist id={listId}>
							{open
								.filter((name) => name && !ignored.includes(name))
								.map((name) => (
									<option key={name} value={name} />
								))}
						</datalist>
						<button type="submit" className="settings-button" disabled={!programName(text)}>
							{t("settings5b.ignored.add")}
						</button>
					</form>
				</>
			}
		/>
	);
}
