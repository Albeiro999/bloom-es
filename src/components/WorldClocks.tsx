import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Plus, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { getFormatLocale, t, useTranslation } from "../i18n";
import { isImeComposing } from "../ime";
import {
	CALENDARS,
	MAX_CLOCKS,
	cityName,
	clockAt,
	isSecondCalendar,
	offsetLabel,
	searchZones,
	secondDate,
	type SecondCalendar
} from "../worldClocks";
import "./QuickPanel.css";
import "./WorldClocks.css";

interface WorldClocksProps {
	zones: readonly string[];
	onZonesChange: (zones: string[]) => void;
	hour24: boolean;
	calendar: SecondCalendar | null;
	onCalendarChange: (calendar: SecondCalendar | null) => void;
	/** Day chosen, in ms; today if none. */
	day?: number | null;
	/** Keeps the notch open while searching or choosing. */
	onPinChange?: (pinned: boolean) => void;
}

// The notch window is WS_EX_NOACTIVATE: it has to be focused to receive keys.
const focusWindow = () => {
	void getCurrentWebviewWindow().setFocus().catch(console.error);
};

export function WorldClocks({
	zones,
	onZonesChange,
	hour24,
	calendar,
	onCalendarChange,
	day,
	onPinChange
}: WorldClocksProps) {
	useTranslation();
	const [now, setNow] = useState(() => new Date());
	const [query, setQuery] = useState<string | null>(null);
	const [active, setActive] = useState(0);
	const listId = useId();
	const refocus = useRef(false);
	const pinned = useRef(false);
	const pinRef = useRef(onPinChange);
	pinRef.current = onPinChange;
	const pin = (value: boolean) => {
		pinned.current = value;
		pinRef.current?.(value);
	};

	useEffect(
		() => () => {
			if (pinned.current) pinRef.current?.(false);
		},
		[]
	);
	useEffect(() => {
		let timer: number;
		const tick = () => {
			setNow(new Date());
			timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000));
		};
		tick();
		return () => window.clearTimeout(timer);
	}, []);

	const locale = getFormatLocale();
	const results =
		query === null
			? []
			: searchZones(query, locale, 8 + zones.length)
					.filter((zone) => !zones.includes(zone))
					.slice(0, 8);
	const close = () => {
		setQuery(null);
		pin(false);
	};
	const add = (zone: string) => {
		refocus.current = true;
		close();
		onZonesChange([...zones, zone].slice(0, MAX_CLOCKS));
	};

	return (
		<div className="wc" onClick={(e) => e.stopPropagation()}>
			<div className="wc-header">
				<span className="wc-title">{t("islandWidgets.clocks.title")}</span>
				{zones.length < MAX_CLOCKS && query === null && (
					<button
						type="button"
						className="qp-icon-btn"
						aria-label={t("islandWidgets.clocks.add")}
						title={t("islandWidgets.clocks.add")}
						ref={(button) => {
							if (!button || !refocus.current) return;
							refocus.current = false;
							button.focus();
						}}
						onClick={() => {
							focusWindow();
							setActive(0);
							setQuery("");
						}}
					>
						<Plus />
					</button>
				)}
			</div>
			{query !== null && (
				<div className="wc-search">
					<input
						autoFocus
						type="text"
						role="combobox"
						aria-expanded={results.length > 0}
						aria-controls={listId}
						aria-autocomplete="list"
						aria-activedescendant={results[active] ? `${listId}-${active}` : undefined}
						aria-label={t("islandWidgets.clocks.search")}
						placeholder={t("islandWidgets.clocks.search")}
						spellCheck={false}
						value={query}
						onMouseDown={focusWindow}
						onFocus={() => {
							focusWindow();
							pin(true);
						}}
						onBlur={close}
						onChange={(e) => {
							setQuery(e.target.value);
							setActive(0);
						}}
						onKeyDown={(e) => {
							e.stopPropagation();
							if (isImeComposing(e)) return;
							if (e.key === "Escape") {
								e.preventDefault();
								refocus.current = true;
								close();
							} else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
								e.preventDefault();
								const step = e.key === "ArrowDown" ? 1 : -1;
								if (results.length) setActive((active + step + results.length) % results.length);
							} else if (e.key === "Enter" && results[active]) {
								e.preventDefault();
								add(results[active]);
							}
						}}
					/>
					<ul id={listId} role="listbox" aria-label={t("islandWidgets.clocks.results")}>
						{results.map((zone, i) => (
							<li
								key={zone}
								id={`${listId}-${i}`}
								role="option"
								aria-selected={i === active}
								onMouseDown={(e) => e.preventDefault()}
								onClick={() => add(zone)}
							>
								<span>{cityName(zone)}</span>
								<small>{zone.split("/")[0]}</small>
							</li>
						))}
					</ul>
					{query.trim() && !results.length && (
						<p className="wc-empty">{t("islandWidgets.clocks.noResults")}</p>
					)}
				</div>
			)}
			<ul className="wc-list">
				{zones.map((zone) => {
					const { time, diffMinutes, dayShift } = clockAt(zone, now, { locale, hour24 });
					const city = cityName(zone);
					return (
						<li key={zone}>
							<div className="wc-place">
								<span>{city}</span>
								<small>
									{offsetLabel(diffMinutes, locale) || t("islandWidgets.clocks.sameTime")}
									{dayShift !== 0 &&
										` · ${t(`islandWidgets.clocks.${dayShift > 0 ? "tomorrow" : "yesterday"}`)}`}
								</small>
							</div>
							<span className="wc-time">{time}</span>
							<button
								type="button"
								className="qp-icon-btn"
								aria-label={t("islandWidgets.clocks.remove", { city })}
								title={t("islandWidgets.clocks.remove", { city })}
								onClick={() => onZonesChange(zones.filter((other) => other !== zone))}
							>
								<X />
							</button>
						</li>
					);
				})}
			</ul>
			<div className="wc-calendar">
				{calendar && <p>{secondDate(day == null ? now : new Date(day), calendar, locale)}</p>}
				<label>
					<span>{t("islandWidgets.clocks.secondCalendar")}</span>
					<select
						value={calendar ?? ""}
						onMouseDown={focusWindow}
						onFocus={() => {
							focusWindow();
							pin(true);
						}}
						onBlur={() => pin(false)}
						onChange={(e) =>
							onCalendarChange(isSecondCalendar(e.target.value) ? e.target.value : null)
						}
					>
						<option value="">{t("islandWidgets.clocks.none")}</option>
						{CALENDARS.map((name) => (
							<option key={name} value={name}>
								{t(`islandWidgets.clocks.calendars.${name}`)}
							</option>
						))}
					</select>
				</label>
			</div>
		</div>
	);
}
