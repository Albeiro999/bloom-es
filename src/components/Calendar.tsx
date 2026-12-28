import { t, tCount, useTranslation, getFormatLocale } from "../i18n";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { startOfDay, type Reminder } from "../reminders";
import "./Reminders.css";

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
		const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
		if (!step) return;
		event.preventDefault();
		const next = new Date(year, monthIndex, day + step);
		if (next.getTime() < todayAt) return;
		goingTo.current = next.getDate();
		if (next.getMonth() === monthIndex) focusDay();
		else onMonthChange(new Date(next.getFullYear(), next.getMonth(), 1));
	};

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
				const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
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
								<ChevronLeft size={13} />
							</button>
							<button
								type="button"
								aria-label={t("ui.calendar.nextMonth")}
								title={t("ui.calendar.nextMonth")}
								onClick={() => changeMonth(1)}
							>
								<ChevronRight size={13} />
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
					if (!onPick) {
						return (
							<div key={day} className={className} aria-current={current}>
								{day}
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
							onKeyDown={(event) => onDayKey(event, day)}
							onClick={() => onPick(at === picked ? null : at)}
						>
							{day}
						</button>
					);
				})}
			</div>
		</div>
	);
}
