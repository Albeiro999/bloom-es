import { t, useTranslation } from "../i18n";
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { useSettingsSync } from "../hooks/useSettingsSync";
import { useTrailingThrottle } from "../hooks/useTrailingThrottle";
import { clampNotes } from "../notes";
import "./QuickPanel.css";

const KEY = "bloom-notes-text";

interface NotesPanelProps {
	/** Keeps the notch open while the textarea has focus. */
	onPinChange: (pinned: boolean) => void;
}

export function NotesPanel({ onPinChange }: NotesPanelProps) {
	useTranslation();
	const [text, setText] = useState(() => clampNotes(localStorage.getItem(KEY) ?? ""));
	const areaRef = useRef<HTMLTextAreaElement>(null);
	const latest = useRef(text);
	const saved = useRef(text);

	const persist = (value: string) => {
		saved.current = value;
		localStorage.setItem(KEY, value);
		invoke("save_setting", { key: KEY, value }).catch(console.error);
	};
	const throttledPersist = useTrailingThrottle(persist, 500);
	const flush = () => {
		if (latest.current !== saved.current) persist(latest.current);
	};
	const flushRef = useRef(flush);
	flushRef.current = flush;

	// The throttle drops its pending save on unmount; write it out instead.
	useEffect(
		() => () => {
			flushRef.current();
			onPinChange(false);
		},
		[onPinChange]
	);

	// Changes from elsewhere (settings file, other window). While typing here,
	// the textarea wins. The mirror already holds the raw string; the sync
	// hook's own value would turn "123" into a number.
	useSettingsSync({
		[KEY]: {
			set: () => {
				if (document.activeElement === areaRef.current) return;
				const next = clampNotes(localStorage.getItem(KEY) ?? "");
				latest.current = next;
				saved.current = next;
				setText(next);
			},
			defaultValue: ""
		}
	});

	return (
		<div className="qp" onClick={(e) => e.stopPropagation()}>
			<div className="qp-header">
				<span className="qp-title">{t("notch.notes.title")}</span>
			</div>
			<textarea
				ref={areaRef}
				className="qp-input qp-notes"
				value={text}
				placeholder={t("notch.notes.placeholder")}
				aria-label={t("notch.notes.title")}
				spellCheck={false}
				onMouseDown={() => {
					// The notch window is WS_EX_NOACTIVATE: DOM focus alone cannot receive
					// typing, so the window is focused first (as the timer's edit field does).
					void getCurrentWebviewWindow().setFocus().catch(console.error);
				}}
				onFocus={() => onPinChange(true)}
				onBlur={() => {
					flush();
					onPinChange(false);
				}}
				onChange={(e) => {
					const next = clampNotes(e.target.value);
					latest.current = next;
					setText(next);
					throttledPersist(next);
				}}
				onKeyDown={(e) => e.stopPropagation()}
				onWheel={(e) => e.stopPropagation()}
			/>
		</div>
	);
}
