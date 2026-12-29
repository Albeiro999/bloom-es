import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useSettingsSync } from "../hooks/useSettingsSync";
import { useTrailingThrottle } from "../hooks/useTrailingThrottle";
import { t, useTranslation } from "../i18n";
import {
	NOTES_MAX_LENGTH,
	addTask,
	applyEdit,
	clampNotes,
	dropTask,
	nextTask,
	noteLines,
	toEditor,
	toSaved,
	toggleTask,
	typedTask,
	type NotesEdit
} from "../notes";
import "./QuickPanel.css";

const KEY = "bloom-notes-text";
/** The counter shows once the text is this close to the limit. */
const COUNTER_FROM = NOTES_MAX_LENGTH - 500;

const readNote = () => toEditor(clampNotes(localStorage.getItem(KEY) ?? ""));

interface NotesPanelProps {
	/** Keeps the notch open while the text is being written. */
	onPinChange: (pinned: boolean) => void;
}

export function NotesPanel({ onPinChange }: NotesPanelProps) {
	useTranslation();
	const [text, setText] = useState(readNote);
	const [savedShown, setSavedShown] = useState(false);
	const [copied, setCopied] = useState(false);
	const areaRef = useRef<HTMLTextAreaElement>(null);
	const latest = useRef(text);
	const saved = useRef(text);
	const quiet = useRef<number | undefined>(undefined);

	const persist = (note: string) => {
		saved.current = note;
		const value = toSaved(note);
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
			window.clearTimeout(quiet.current);
			onPinChange(false);
		},
		[onPinChange]
	);

	// Changes from elsewhere (settings file, other window). What is being written
	// here wins. The mirror already holds the raw string; the sync hook's own
	// value would turn "123" into a number.
	useSettingsSync({
		[KEY]: {
			set: () => {
				if (document.activeElement === areaRef.current || latest.current !== saved.current) return;
				latest.current = saved.current = readNote();
				setText(latest.current);
			},
			defaultValue: ""
		}
	});

	const update = (note: string) => {
		latest.current = note;
		setText(note);
		throttledPersist(note);
		// "Saved" waits for a pause, not to blink along with every key.
		window.clearTimeout(quiet.current);
		setSavedShown(false);
		quiet.current = window.setTimeout(() => {
			setSavedShown(true);
			quiet.current = window.setTimeout(() => setSavedShown(false), 1400);
		}, 800);
	};

	const change = ({ start, end, insert }: NotesEdit, keepCaret = false) => {
		const area = areaRef.current;
		if (!area || document.activeElement !== area) {
			update(applyEdit(latest.current, { start, end, insert }));
			return;
		}
		const caret = [area.selectionStart, area.selectionEnd] as const;
		area.setSelectionRange(start, end);
		// The field's own command, so Ctrl+Z undoes it like anything typed.
		document.execCommand(insert ? "insertText" : "delete", false, insert);
		if (keepCaret) area.setSelectionRange(...caret);
	};

	const newTask = async () => {
		const area = areaRef.current!;
		await getCurrentWebviewWindow().setFocus().catch(console.error);
		area.focus();
		change(addTask(latest.current, area.selectionStart));
	};
	useEffect(() => {
		if (!copied) return;
		const timer = window.setTimeout(() => setCopied(false), 1400);
		return () => window.clearTimeout(timer);
	}, [copied]);

	const length = toSaved(text).length;
	return (
		<div className="qp" onClick={(e) => e.stopPropagation()}>
			<div className="qp-header">
				<span className="qp-title">{t("notch.notes.title")}</span>
				{length >= COUNTER_FROM ? (
					<span className="qp-notes-count">
						{length} / {NOTES_MAX_LENGTH}
					</span>
				) : (
					<span
						className={`qp-notes-saved${savedShown ? " is-shown" : ""}`}
						aria-hidden={!savedShown}
					>
						<Check size={11} strokeWidth={2.8} />
						{t("notch.notes.saved")}
					</span>
				)}
				<button
					type="button"
					className="qp-notes-tool"
					disabled={length >= NOTES_MAX_LENGTH - 6}
					// The caret stays where it was.
					onMouseDown={(e) => e.preventDefault()}
					onClick={() => void newTask()}
				>
					{t("notch.notes.addTask")}
				</button>
				<button
					type="button"
					className="qp-notes-tool"
					disabled={!text.trim()}
					onMouseDown={(e) => e.preventDefault()}
					onClick={() => {
						writeText(toSaved(text)).then(() => setCopied(true), console.error);
					}}
				>
					{copied ? (
						<Check size={13} strokeWidth={2.4} aria-hidden="true" />
					) : (
						<Copy size={13} strokeWidth={2} aria-hidden="true" />
					)}
					<span role="status">{t(copied ? "notch.notes.copied" : "notch.notes.copy")}</span>
				</button>
			</div>
			<div className="qp-notes-page" onWheel={(e) => e.stopPropagation()}>
				<div className="qp-mirrored">
					<textarea
						ref={areaRef}
						value={text}
						maxLength={NOTES_MAX_LENGTH - (length - text.length)}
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
							const { value, selectionStart } = e.currentTarget;
							update(value);
							const task = typedTask(value, selectionStart);
							if (task) queueMicrotask(() => change(task));
						}}
						onPaste={(e) => {
							const { value, selectionStart: start, selectionEnd: end } = e.currentTarget;
							const pasted = e.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n");
							// Tasks that come from elsewhere are tasks here too.
							const insert = toEditor(pasted);
							if (insert === pasted || (start && value[start - 1] !== "\n")) return;
							e.preventDefault();
							change({ start, end, insert });
						}}
						onKeyDown={(e) => {
							e.stopPropagation();
							const { value, selectionStart: caret, selectionEnd } = e.currentTarget;
							if (e.nativeEvent.isComposing) return;
							if (e.key === "Escape") e.currentTarget.blur();
							if (e.shiftKey || caret !== selectionEnd) return;
							const task =
								e.key === "Enter"
									? nextTask(value, caret)
									: e.key === "Backspace"
										? dropTask(value, caret)
										: null;
							if (!task) return;
							e.preventDefault();
							change(task);
						}}
					/>
					<div>
						{noteLines(text).map((line, i) => (
							<p key={i} className={line.done ? "is-done" : undefined}>
								{line.box && (
									<>
										{line.indent}
										<span className="qp-notes-box">
											{line.box}
											<button
												type="button"
												role="checkbox"
												aria-checked={line.done}
												aria-label={line.text || t("notch.notes.task")}
												// The caret stays where it was.
												onMouseDown={(e) => e.preventDefault()}
												onClick={() => change(toggleTask(line), true)}
											>
												<Check strokeWidth={3.6} />
											</button>
										</span>
									</>
								)}
								<span aria-hidden="true">{line.text || "\u200b"}</span>
							</p>
						))}
					</div>
				</div>
			</div>
		</div>
	);
}
