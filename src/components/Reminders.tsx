import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { AnimatePresence, m, useIsPresent } from "framer-motion";
import { AlarmClock, Check, CornerDownLeft, Plus, Repeat, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { useFlag } from "../hooks/useFlag";
import { useFlip } from "../hooks/useFlip";
import { useUndoableRemoval } from "../hooks/useUndoableRemoval";
import { getFormatLocale, t, useTranslation } from "../i18n";
import {
	everyText,
	readDraft,
	REMINDER_TEXT_MAX,
	REMINDERS_MAX,
	startOfDay,
	suggestTimes,
	type Draft,
	type Reminder
} from "../reminders";
import { UndoBar } from "./UndoBar";
import "./QuickPanel.css";
import "./Reminders.css";

const DAY_MS = 86_400_000;
/** A reminder ticked by mistake can be unticked for this long. */
const REGRET_MS = 4500;

const capital = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

function timeText(at: number, clock24h: boolean): string {
	const time = new Date(at).toLocaleTimeString(getFormatLocale(), {
		hour: "numeric",
		minute: "2-digit",
		hour12: !clock24h
	});
	// The column is narrow: "6:00 pm" instead of "6:00 p. m."
	return time.replace(/\s*([ap])\.?\s?m\.?$/i, (_, half: string) => `\u00a0${half.toLowerCase()}m`);
}

/** "Hoy", "Mañana", "Lun 28 dic": the closest days by their name. */
function dayText(at: number, now: number): string {
	const days = Math.round((startOfDay(at) - startOfDay(now)) / DAY_MS);
	if (Math.abs(days) < 2) {
		const relative = new Intl.RelativeTimeFormat(getFormatLocale(), { numeric: "auto" });
		return capital(relative.format(days, "day"));
	}
	const date = new Date(at).toLocaleDateString(getFormatLocale(), {
		weekday: "short",
		day: "numeric",
		month: "short",
		year: days > 330 ? "numeric" : undefined
	});
	return capital(date.replace(",", ""));
}

/** "Mañana, 10:00", "8:00 pm", "4 ene, 8:00 pm": the page beside it has the day,
 * so a date is only for another month. */
function draftWhen(at: number, now: number, clock24h: boolean): string {
	const time = timeText(at, clock24h);
	const days = Math.round((startOfDay(at) - startOfDay(now)) / DAY_MS);
	if (days < 2) return `${dayText(at, now)}, ${time}`;
	if (days < 31 && new Date(at).getMonth() === new Date(now).getMonth()) return time;
	const date = new Date(at).toLocaleDateString(getFormatLocale(), {
		day: "numeric",
		month: "short",
		year: days > 330 ? "numeric" : undefined
	});
	return `${date}, ${time}`;
}

/** A text with the words that say when lit up. */
function Lit({ text, said }: Pick<Draft, "text" | "said">) {
	return (
		<>
			{said.map(([from, to], i) => (
				<span key={i}>
					{text.slice(i ? said[i - 1][1] : 0, from)}
					<mark>{text.slice(from, to)}</mark>
				</span>
			))}
			{text.slice(said[said.length - 1]?.[1] ?? 0)}
		</>
	);
}

/** The day as a page of a calendar. */
function DayPage({ at }: { at: number }) {
	const date = new Date(at);
	return (
		<span className="rem-page" aria-hidden="true">
			<small>{date.toLocaleDateString(getFormatLocale(), { weekday: "short" }).slice(0, 3)}</small>
			<b key={date.getDate()}>{date.getDate()}</b>
		</span>
	);
}

interface FieldProps {
	day: number | null;
	full: boolean;
	clock24h: boolean;
	text: string;
	onText: (text: string) => void;
	onAdd: (text: string, at: number, every?: string) => void;
	onPinChange: (pinned: boolean) => void;
	onDraftDay?: (day: number | null) => void;
}

/** Where a reminder is written. What it understands shows below as it is typed. */
function ReminderField(props: FieldProps) {
	const { day, full, clock24h, text, onText, onAdd, onPinChange, onDraftDay } = props;
	const areaRef = useRef<HTMLTextAreaElement>(null);
	const [chosen, setChosen] = useState(0);
	const now = new Date();
	const draft = readDraft(text, now, day);
	const what = draft.text || t("notch.search.reminder");
	const offers = draft.at === null ? suggestTimes(now, day) : [];
	const draftDay = text.trim() && draft.at !== null ? startOfDay(draft.at) : null;
	const when =
		draft.at === null
			? ""
			: draft.every
				? capital(everyText({ at: draft.at, every: draft.every }, (at) => timeText(at, clock24h)))
				: draftWhen(draft.at, now.getTime(), clock24h);

	useEffect(() => onDraftDay?.(draftDay), [draftDay, onDraftDay]);
	useEffect(
		() => () => {
			onPinChange(false);
			onDraftDay?.(null);
		},
		[onPinChange, onDraftDay]
	);

	const write = (value: string) => {
		setChosen(0);
		onText(value.replace(/\s*\n\s*/g, " "));
	};
	const add = (at: number, every?: string) => {
		onAdd(what, at, every);
		write("");
	};
	// Read again: the minutes since it was typed count in "en 10 min".
	const submit = () => {
		const { at, every } = readDraft(text, new Date(), day);
		const time = at ?? offers[chosen]?.at;
		if (text.trim() && time) add(time, every);
	};

	return (
		<>
			<div className="rem-field" onClick={() => areaRef.current?.focus()}>
				<Plus size={13} strokeWidth={2.4} aria-hidden="true" />
				<div className="qp-mirrored">
					<div aria-hidden="true">
						<Lit text={text} said={draft.said} />
						&#8203;
					</div>
					<textarea
						ref={areaRef}
						rows={1}
						value={text}
						maxLength={REMINDER_TEXT_MAX}
						disabled={full}
						placeholder={t(full ? "notch.reminders.full" : "notch.reminders.placeholder")}
						aria-label={t("notch.reminders.placeholder")}
						spellCheck={false}
						onMouseDown={() => {
							// The notch window is WS_EX_NOACTIVATE: DOM focus alone cannot receive
							// typing, so the window is focused first (as the timer's edit field does).
							void getCurrentWebviewWindow().setFocus().catch(console.error);
						}}
						onFocus={() => onPinChange(true)}
						onBlur={() => onPinChange(false)}
						onChange={(e) => write(e.currentTarget.value)}
						onKeyDown={(e) => {
							e.stopPropagation();
							if (e.nativeEvent.isComposing) return;
							const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
							if (e.key === "Enter") {
								e.preventDefault();
								submit();
							} else if (e.key === "Escape") {
								if (text) write("");
								else e.currentTarget.blur();
							} else if (step && text.trim() && offers.length) {
								e.preventDefault();
								setChosen((chosen + step + offers.length) % offers.length);
							}
						}}
					/>
				</div>
			</div>
			{text.trim() !== "" && (
				<div className="rem-draft" aria-live="polite">
					{draft.at !== null ? (
						<button type="button" className="rem-card" onClick={() => add(draft.at!, draft.every)}>
							<DayPage at={draft.at} />
							<span className="rem-text">
								<span className="rem-what">{what}</span>
								<span className="rem-when" key={when}>
									{when}
								</span>
							</span>
							{/* With several times a day, the room is for them. */}
							{!draft.every?.includes(",") && (
								<CornerDownLeft className="rem-enter" size={13} strokeWidth={2.4} />
							)}
						</button>
					) : (
						<>
							<p className="rem-ask">{t("notch.reminders.when")}</p>
							{offers.map(({ when, at }, i) => (
								<button
									key={when}
									type="button"
									className={`rem-offer${i === chosen ? " is-chosen" : ""}`}
									onMouseMove={() => setChosen(i)}
									onClick={() => add(at)}
								>
									{t(`notch.reminders.${when}`)}
									<span>{timeText(at, clock24h)}</span>
								</button>
							))}
						</>
					)}
				</div>
			)}
		</>
	);
}

export interface RemindersListProps {
	reminders: Reminder[];
	/** Day shown (midnight, local time); null shows what comes next. */
	day: number | null;
	/** Lets go of the day shown. */
	onDayChange?: (day: number | null) => void;
	/** Day of the reminder being written, for the calendar to point at. */
	onDraftDay?: (day: number | null) => void;
	onAdd: (text: string, at: number, every?: string) => void;
	onDone: (reminder: Reminder) => void;
	onRemove: (id: string) => void;
	onPinChange: (pinned: boolean) => void;
}

/** Reminders beside the calendar, with a field that understands "llamar a Ana mañana a las 6". */
export function RemindersList(props: RemindersListProps) {
	const { reminders, day, onDayChange, onDraftDay, onAdd, onDone, onRemove, onPinChange } = props;
	useTranslation();
	const clock24h = useFlag("bloom-time-format-24h");
	const [text, setText] = useState("");
	const [fresh, setFresh] = useState<{ text: string; at: number } | null>(null);
	const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
	const pending = useRef(new Map<string, { timer: number; reminder: Reminder }>());
	const doneRef = useRef(onDone);
	doneRef.current = onDone;
	// The first reading makes its patterns: before the first key.
	useEffect(() => {
		const idle = requestIdleCallback(() => readDraft("a", new Date()));
		return () => cancelIdleCallback(idle);
	}, []);

	// What was ticked is done as soon as the panel closes, before it leaves the
	// list: otherwise one that is due would pop up on the way out.
	const present = useIsPresent();
	useLayoutEffect(
		() => () => {
			for (const { timer, reminder } of pending.current.values()) {
				window.clearTimeout(timer);
				doneRef.current(reminder);
			}
			pending.current.clear();
		},
		[present]
	);

	/** Lets go of a tick; false when there was none. */
	const untick = (id: string) => {
		window.clearTimeout(pending.current.get(id)?.timer);
		const was = pending.current.delete(id);
		setTicked(new Set(pending.current.keys()));
		return was;
	};
	const tick = (reminder: Reminder) => {
		if (untick(reminder.id)) return;
		const timer = window.setTimeout(() => {
			untick(reminder.id);
			doneRef.current(reminder);
		}, REGRET_MS);
		pending.current.set(reminder.id, { timer, reminder });
		setTicked(new Set(pending.current.keys()));
	};

	const { removing, remove, undo } = useUndoableRemoval((ids) => ids.forEach(onRemove));

	const now = Date.now();
	const example = t("notch.reminders.example");
	const shown = reminders.filter(
		({ id, at }) => !removing.includes(id) && (day === null || startOfDay(at) === day)
	);
	const listRef = useRef<HTMLUListElement>(null);
	useFlip(listRef, "li", [shown.map(({ id }) => id).join()]);

	return (
		<section className="rem" aria-label={t("notch.reminders.title")}>
			<ReminderField
				day={day}
				full={reminders.length >= REMINDERS_MAX}
				clock24h={clock24h}
				text={text}
				onText={setText}
				onPinChange={onPinChange}
				onDraftDay={onDraftDay}
				onAdd={(what, at, every) => {
					onAdd(what, at, every);
					setFresh({ text: what, at });
					if (day !== null && startOfDay(at) !== day) onDayChange?.(null);
				}}
			/>
			{text.trim() === "" && (
				<div className="rem-body">
					{day !== null && (
						<button
							type="button"
							className="rem-day"
							title={t("notch.reminders.allDays")}
							onClick={() => onDayChange?.(null)}
						>
							{dayText(day, now)}
							<X size={11} strokeWidth={2.6} aria-hidden="true" />
						</button>
					)}
					{shown.length > 0 ? (
						<ul ref={listRef} className="qp-list rem-list" onWheel={(e) => e.stopPropagation()}>
							<AnimatePresence initial={false} mode="popLayout">
								{shown.map((reminder) => {
									const { id, at, every } = reminder;
									const isFresh = fresh?.text === reminder.text && fresh.at === at;
									const isDone = ticked.has(id);
									const isLate = at <= now;
									return (
										<m.li
											key={id}
											exit={{ opacity: 0, transition: { duration: 0.11 } }}
											transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
											ref={(el) => {
												if (isFresh) el?.scrollIntoView({ block: "nearest" });
											}}
											className={`rem-row${isDone ? " is-done" : ""}${isFresh ? " is-fresh" : ""}${isLate ? " is-late" : ""}`}
										>
											<button
												type="button"
												role="checkbox"
												aria-checked={isDone}
												aria-label={reminder.text}
												className="rem-check"
												onClick={() => tick(reminder)}
											>
												<Check size={10} strokeWidth={3.4} />
											</button>
											<span className="rem-text">
												<span className="rem-what" title={reminder.text}>
													{reminder.text}
												</span>
												<span className="rem-when">
													{day === null && `${dayText(at, now)}, `}
													{timeText(at, clock24h)}
												</span>
												{every && (
													<span className="rem-every">
														<Repeat strokeWidth={2.6} aria-hidden="true" />
														{capital(
															everyText(
																reminder,
																// Its time is above; several, no.
																every.includes(",") ? (at) => timeText(at, clock24h) : undefined
															)
														)}
													</span>
												)}
											</span>
											{every && (
												<button
													type="button"
													className="qp-icon-btn"
													aria-label={t("notch.reminders.remove")}
													title={t("notch.reminders.remove")}
													onClick={() => {
														untick(id);
														remove(id);
													}}
												>
													<X />
												</button>
											)}
										</m.li>
									);
								})}
							</AnimatePresence>
						</ul>
					) : day !== null ? (
						<p className="rem-empty">{t("notch.reminders.emptyDay")}</p>
					) : (
						<div className="rem-empty">
							<p>{t("notch.reminders.empty")}</p>
							<button type="button" onClick={() => setText(example)}>
								<Lit text={example} said={readDraft(example, new Date()).said} />
							</button>
						</div>
					)}
				</div>
			)}
			<UndoBar count={removing.length} onUndo={undo} />
		</section>
	);
}

export interface ReminderAlertProps {
	reminder: Reminder;
	onDone: () => void;
	/** Reminds again in this many minutes. */
	onSnooze: (minutes: number) => void;
}

/** Card the notch opens when a reminder is due. */
export function ReminderAlert({ reminder, onDone, onSnooze }: ReminderAlertProps) {
	useTranslation();
	const clock24h = useFlag("bloom-time-format-24h");
	const now = Date.now();
	const { text, at } = reminder;
	// The second press of a double click lands on the next one, still unread.
	const once = (act: () => void) => (e: MouseEvent) => {
		if (e.detail !== 2) act();
	};
	return (
		<section className="rem-alert" role="alert">
			<span className="rem-bell" aria-hidden="true">
				<AlarmClock size={20} strokeWidth={2.2} />
			</span>
			<div className="rem-alert-text">
				<p title={text}>{text}</p>
				<span>
					{/* One that came due with the PC off says when it was. */}
					{now - at < 60_000 ? t("notch.reminders.now") : dayText(at, now)},{" "}
					{timeText(at, clock24h)}
				</span>
			</div>
			<div className="rem-alert-do">
				<button type="button" className="is-main" onClick={once(onDone)}>
					{t("notch.reminders.done")}
				</button>
				<button type="button" onClick={once(() => onSnooze(10))}>
					{t("notch.reminders.later")}
				</button>
			</div>
		</section>
	);
}
