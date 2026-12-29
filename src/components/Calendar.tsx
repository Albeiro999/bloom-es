import { t, tCount, useTranslation, getFormatLocale, flow } from "../i18n";
import { Suspense, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Check, ChevronLeft, ChevronRight, Globe } from "lucide-react";
import { useFlag } from "../hooks/useFlag";
import { useSettingsSync } from "../hooks/useSettingsSync";
import { loadedAhead } from "../loadedAhead";
import { startOfDay, type Reminder } from "../reminders";
import { saveSettings } from "../saveSettings";
import { listen } from "../tauriEvent";
import { isSecondCalendar, parseClocks, secondDate, secondDay } from "../worldClocks";
import "./Reminders.css";

const [WorldClocks] = loadedAhead(async () => (await import("./WorldClocks")).WorldClocks);

const CLOCKS_KEY = "bloom-calendar-clocks";
const SECOND_KEY = "bloom-calendar-second";

/** An event of the calendars the user added, as the backend tells it. */
export interface CalendarEvent {
	id: string;
	title: string;
	start_ms: number;
	end_ms: number;
	all_day: boolean;
	location: string | null;
	meeting_url: string | null;
	source_index: number;
}

export interface NextMeeting {
	event: CalendarEvent;
	/** Until it starts; 0 once it has. */
	minutes: number;
	/** About to start, or just started. */
	soon: boolean;
	/** Where to join it. */
	link: string | null;
}

const MINUTE = 60_000;
const MEETING_AHEAD_MS = 60 * MINUTE;
const MEETING_SOON_MS = 5 * MINUTE;
/** For whoever is late. */
const MEETING_LATE_MS = 5 * MINUTE;
const MEETING_HOSTS =
	/(?:^|\.)(?:meet\.google\.com|zoom\.us|teams\.microsoft\.com|teams\.live\.com|webex\.com|meet\.jit\.si)$/;

/**
 * The address to join a meeting. It comes from a calendar anyone can write in: only
 * https, never one that hides its site behind a user name, and from the free text of
 * the place only the known services.
 */
export function meetingLink({
	meeting_url,
	location
}: Pick<CalendarEvent, "meeting_url" | "location">): string | null {
	const found = meeting_url ?? /https:\/\/[^\s<>"]+/i.exec(location ?? "")?.[0];
	try {
		const url = new URL(found ?? "");
		if (url.protocol !== "https:" || url.username || url.password) return null;
		return meeting_url || MEETING_HOSTS.test(url.hostname) ? url.href : null;
	} catch {
		return null;
	}
}

/** The first one that starts within the hour, or that started a moment ago. */
export function nextMeeting(events: readonly CalendarEvent[], now: number): NextMeeting | null {
	const event = events
		.filter(
			({ all_day, start_ms, end_ms }) =>
				!all_day &&
				start_ms - now < MEETING_AHEAD_MS &&
				start_ms + MEETING_LATE_MS > now &&
				end_ms > now
		)
		.sort((a, b) => a.start_ms - b.start_ms)[0];
	if (!event) return null;
	return {
		event,
		minutes: Math.max(0, Math.ceil((event.start_ms - now) / MINUTE)),
		soon: event.start_ms - now <= MEETING_SOON_MS,
		link: meetingLink(event)
	};
}

/** The next meeting of the added calendars; without any, it only asks once an hour. */
export function useNextMeeting(enabled: boolean): NextMeeting | null {
	const [events, setEvents] = useState<CalendarEvent[]>([]);
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		if (!enabled) return;
		let current = true;
		const load = () => {
			const at = Date.now();
			invoke<CalendarEvent[]>("get_calendar_events", {
				fromMs: at - MEETING_LATE_MS,
				toMs: at + 3 * MEETING_AHEAD_MS
			}).then(
				(all) => {
					if (!current) return;
					setEvents(all);
					setNow(Date.now());
				},
				() => {}
			);
		};
		load();
		const timer = window.setInterval(load, 60 * MINUTE);
		const unlisten = listen("calendar-events-updated", load);
		return () => {
			current = false;
			window.clearInterval(timer);
			unlisten.then((stop) => stop());
			setEvents([]);
		};
	}, [enabled]);
	const waiting = events.length > 0;
	useEffect(() => {
		if (!waiting) return;
		let timer: number;
		const tick = () => {
			setNow(Date.now());
			timer = window.setTimeout(tick, MINUTE - (Date.now() % MINUTE));
		};
		tick();
		return () => window.clearTimeout(timer);
	}, [waiting]);
	return nextMeeting(events, now);
}

export function calendarOffset(month: Date, mondayFirst = false): number {
	return (month.getDay() + (mondayFirst ? 6 : 0)) % 7;
}

export function calendarRows(month: Date, mondayFirst = false): number {
	return Math.ceil(
		(calendarOffset(month, mondayFirst) +
			new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()) /
			7
	);
}

export function Calendar({
	month,
	mondayFirst = false,
	onMonthChange,
	onPinChange,
	reminders,
	picked = null,
	draft = null,
	onPick
}: {
	month: Date;
	mondayFirst?: boolean;
	onMonthChange: (month: Date) => void;
	/** Keeps the notch open while the month/year picker is being edited. */
	onPinChange?: (pinned: boolean) => void;
	/** Their days carry a dot. */
	reminders?: readonly Reminder[];
	/** Day chosen (midnight, local time). */
	picked?: number | null;
	/** Day of the reminder being written. */
	draft?: number | null;
	/** Lets the days be chosen; choosing the same one again lets go of it. */
	onPick?: (day: number | null) => void;
}) {
	useTranslation();
	const monthNames = Array.from({ length: 12 }, (_, month) =>
		new Date(2024, month, 1).toLocaleString(getFormatLocale(), { month: "long" })
	);
	const [today, setToday] = useState(() => new Date());
	const lastWheel = useRef(0);
	const [editing, setEditing] = useState(false);
	const clocksEnabled = useFlag("bloom-calendar-clocks-enabled");
	const hour24 = useFlag("bloom-time-format-24h");
	const [clocksOpen, setClocksOpen] = useState(false);
	const [zones, setZones] = useState(() => parseClocks(localStorage.getItem(CLOCKS_KEY)));
	const [secondSaved, setSecond] = useState(() => localStorage.getItem(SECOND_KEY));
	useSettingsSync({
		[CLOCKS_KEY]: { set: (v) => setZones(parseClocks(v)), defaultValue: null, raw: true },
		[SECOND_KEY]: { set: setSecond, defaultValue: null, raw: true }
	});
	const second = clocksEnabled && isSecondCalendar(secondSaved) ? secondSaved : null;
	const refocusClocks = useRef(false);
	useEffect(() => {
		const interval = setInterval(() => setToday(new Date()), 60_000);
		return () => clearInterval(interval);
	}, []);
	// The picker closes when focus leaves the header, so it is shown only while
	// being edited; the cleanup also covers unmounting mid-edit.
	useEffect(() => {
		if (!editing || !onPinChange) return;
		onPinChange(true);
		return () => onPinChange(false);
	}, [editing, onPinChange]);
	const year = month.getFullYear();
	const monthIndex = month.getMonth();
	const changeMonth = (offset: number) => {
		const next = new Date(year, monthIndex + offset, 1);
		if (next.getFullYear() >= 100 && next.getFullYear() <= 9999) onMonthChange(next);
	};
	const goToday = () => {
		const now = new Date();
		setToday(now);
		onMonthChange(new Date(now.getFullYear(), now.getMonth(), 1));
	};
	const isCurrentMonth = year === today.getFullYear() && monthIndex === today.getMonth();
	const totalDays = new Date(year, monthIndex + 1, 0).getDate();
	const todayAt = startOfDay(today);
	const perDay = new Map<number, number>();
	for (const { at } of reminders ?? []) {
		perDay.set(startOfDay(at), (perDay.get(startOfDay(at)) ?? 0) + 1);
	}

	// Arrow keys go from day to day, also into the next month.
	const gridRef = useRef<HTMLDivElement>(null);
	const goingTo = useRef<number | null>(null);
	const focusDay = () => {
		if (goingTo.current === null) return;
		gridRef.current?.querySelector<HTMLElement>(`[data-day="${goingTo.current}"]`)?.focus();
		goingTo.current = null;
	};
	useEffect(focusDay, [month]);
	const onDayKey = (event: KeyboardEvent, day: number) => {
		const step = { ArrowLeft: -flow(), ArrowRight: flow(), ArrowUp: -7, ArrowDown: 7 }[event.key];
		if (!step) return;
		event.preventDefault();
		const next = new Date(year, monthIndex, day + step);
		if (next.getTime() < todayAt) return;
		goingTo.current = next.getDate();
		if (next.getMonth() === monthIndex) focusDay();
		else onMonthChange(new Date(next.getFullYear(), next.getMonth(), 1));
	};

	if (clocksEnabled && clocksOpen) {
		return (
			<div className="calendar-container calendar-clocks">
				<button
					type="button"
					autoFocus
					aria-label={t("wire3c.calendar.back")}
					title={t("wire3c.calendar.back")}
					onClick={() => {
						refocusClocks.current = true;
						setClocksOpen(false);
					}}
				>
					<ChevronLeft size={14} className="dir-flip" />
				</button>
				<Suspense fallback={null}>
					<WorldClocks
						zones={zones}
						onZonesChange={(next) => {
							setZones(next);
							saveSettings({ [CLOCKS_KEY]: JSON.stringify(next) }).catch(console.error);
						}}
						hour24={hour24}
						calendar={second}
						onCalendarChange={(next) => {
							setSecond(next);
							saveSettings({ [SECOND_KEY]: next ?? "" }).catch(console.error);
						}}
						day={picked}
						onPinChange={onPinChange}
					/>
				</Suspense>
			</div>
		);
	}

	return (
		<div
			className="calendar-container"
			tabIndex={0}
			aria-label={t("ui.calendar.calendarPageUpAndPageDownChangeMonthHoldShift")}
			onKeyDown={(event) => {
				if ((event.target as HTMLElement).matches("input, select, button:not(.calendar-day)"))
					return;
				if (event.key === "PageUp" || event.key === "PageDown") {
					event.preventDefault();
					changeMonth((event.key === "PageUp" ? -1 : 1) * (event.shiftKey ? 12 : 1));
				} else if (event.key === "Home") {
					event.preventDefault();
					goToday();
				}
			}}
			onWheel={(event) => {
				event.stopPropagation();
				if ((event.target as HTMLElement).closest("input, select")) return;
				const delta =
					Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX * flow() : event.deltaY;
				if (Math.abs(delta) < 5 || Date.now() - lastWheel.current < 300) return;
				lastWheel.current = Date.now();
				changeMonth((delta > 0 ? 1 : -1) * (event.shiftKey ? 12 : 1));
			}}
		>
			<div
				className="calendar-header"
				onBlur={(event) => {
					if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setEditing(false);
				}}
				onKeyDown={(event) => {
					if (event.key !== "Escape" || !editing) return;
					event.preventDefault();
					setEditing(false);
				}}
			>
				{editing ? (
					<div className="calendar-month-picker">
						<select
							autoFocus
							aria-label={t("ui.calendar.month")}
							value={monthIndex}
							onFocus={() => {
								void getCurrentWebviewWindow().setFocus().catch(console.error);
							}}
							onChange={(event) => onMonthChange(new Date(year, Number(event.target.value), 1))}
						>
							{monthNames.map((name, index) => (
								<option key={name} value={index}>
									{name}
								</option>
							))}
						</select>
						<input
							key={year}
							type="number"
							aria-label={t("ui.calendar.year")}
							min={100}
							max={9999}
							defaultValue={year}
							onFocus={() => {
								void getCurrentWebviewWindow().setFocus().catch(console.error);
							}}
							onBlur={(event) => {
								const value = Number(event.currentTarget.value);
								if (Number.isInteger(value) && value >= 100 && value <= 9999)
									onMonthChange(new Date(value, monthIndex, 1));
								else event.currentTarget.value = String(year);
							}}
							onKeyDown={(event) => {
								if (event.key === "Enter") {
									event.currentTarget.blur();
									setEditing(false);
								}
							}}
						/>
						<button
							type="button"
							aria-label={t("ui.calendar.doneChoosingMonth")}
							onClick={() => setEditing(false)}
						>
							<Check size={13} />
						</button>
					</div>
				) : (
					<>
						<button
							type="button"
							className="calendar-heading"
							onClick={() => setEditing(true)}
							title={t("ui.calendar.changeMonthOrYearScrollToBrowseShiftScrollChanges")}
						>
							{monthNames[monthIndex]} {year}
						</button>
						<div
							className="calendar-navigation"
							role="group"
							aria-label={t("ui.calendar.browseMonths")}
						>
							<button
								type="button"
								aria-label={t("ui.calendar.previousMonth")}
								title={t("ui.calendar.previousMonth")}
								onClick={() => changeMonth(-1)}
							>
								<ChevronLeft size={13} className="dir-flip" />
							</button>
							<button
								type="button"
								aria-label={t("ui.calendar.nextMonth")}
								title={t("ui.calendar.nextMonth")}
								onClick={() => changeMonth(1)}
							>
								<ChevronRight size={13} className="dir-flip" />
							</button>
						</div>
					</>
				)}
				<button
					type="button"
					className={`calendar-today${isCurrentMonth ? " is-current" : ""}`}
					disabled={isCurrentMonth}
					aria-hidden={isCurrentMonth}
					onClick={() => {
						goToday();
						setEditing(false);
					}}
				>
					{t("ui.calendar.today")}
				</button>
				{clocksEnabled && !editing && (
					<button
						type="button"
						className="calendar-clocks-open"
						aria-label={t("wire3c.calendar.clocks")}
						title={t("wire3c.calendar.clocks")}
						ref={(button) => {
							if (!button || !refocusClocks.current) return;
							refocusClocks.current = false;
							button.focus();
						}}
						onClick={() => setClocksOpen(true)}
					>
						<Globe size={12} />
					</button>
				)}
			</div>
			<div
				ref={gridRef}
				className="calendar-grid"
				aria-label={month.toLocaleDateString(getFormatLocale(), { month: "long", year: "numeric" })}
			>
				{Array.from({ length: 7 }, (_, index) =>
					new Intl.DateTimeFormat(getFormatLocale(), { weekday: "short" }).format(
						new Date(2024, 0, 7 + index + (mondayFirst ? 1 : 0))
					)
				).map((day, index) => (
					<div key={index} className="day-name">
						{day}
					</div>
				))}
				{Array.from({ length: calendarOffset(month, mondayFirst) }, (_, index) => (
					<div key={`empty-${index}`} aria-hidden="true" />
				))}
				{Array.from({ length: totalDays }, (_, index) => {
					const day = index + 1;
					const at = new Date(year, monthIndex, day).getTime();
					const isToday = at === todayAt;
					const count = perDay.get(at) ?? 0;
					const className = `calendar-day${isToday ? " today" : ""}${count ? " has-reminders" : ""}${at === draft ? " is-draft" : ""}`;
					const current = isToday ? ("date" as const) : undefined;
					const other = second && (
						<small className="calendar-second" aria-hidden="true">
							{secondDay(new Date(at), second, getFormatLocale())}
						</small>
					);
					const title = second ? secondDate(new Date(at), second, getFormatLocale()) : undefined;
					if (!onPick) {
						return (
							<div key={day} className={className} title={title} aria-current={current}>
								{day}
								{other}
							</div>
						);
					}
					const date = new Date(at).toLocaleDateString(getFormatLocale(), {
						weekday: "long",
						day: "numeric",
						month: "long"
					});
					return (
						<button
							key={day}
							type="button"
							data-day={day}
							className={className}
							// Only one day is a stop for Tab; the arrows reach the others.
							tabIndex={
								at === picked || (picked === null && (isToday || (!isCurrentMonth && day === 1)))
									? 0
									: -1
							}
							disabled={at < todayAt && !count}
							aria-current={current}
							aria-pressed={at === picked}
							aria-label={count ? tCount("notch.reminders.onDay", count, { day: date }) : date}
							title={title}
							onKeyDown={(event) => onDayKey(event, day)}
							onClick={() => onPick(at === picked ? null : at)}
						>
							{day}
							{other}
						</button>
					);
				})}
			</div>
		</div>
	);
}
