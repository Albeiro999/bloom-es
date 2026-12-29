import { Bell } from "lucide-react";
import { useState } from "react";
import type { BloomApp } from "../bloomIcons/types";
import { greetingOf, partOfDay, type PartOfDay } from "../dayGreeting";
import { useForecast, weatherIconForCode } from "../hooks/useWeather";
import { getFormatLocale, t, useTranslation } from "../i18n";
import { remindersOn, type Reminder } from "../reminders";
import { lookAhead } from "../weather";
import { BloomBadge } from "./BloomBadge";
import "./DayCard.css";

const SUN = (
	<g stroke="var(--a)" strokeWidth="2.3" strokeLinecap="round">
		<circle cx="12" cy="12" r="4.1" fill="var(--a)" stroke="none" />
		<path d="M12 2.9v2.2M12 18.9v2.2M2.9 12h2.2M18.9 12h2.2M5.6 5.6l1.5 1.5M16.9 16.9l1.5 1.5M5.6 18.4l1.5-1.5M16.9 7.1l1.5-1.5" />
	</g>
);

/** The flower of each part of the day. */
const FLOWERS: Record<PartOfDay, Pick<BloomApp, "colors" | "symbol"> & { ink?: string }> = {
	morning: { colors: ["#ffe07a", "#ffb02e"], ink: "#7a4100", symbol: SUN },
	afternoon: { colors: ["#ffb978", "#ee5a6f"], symbol: SUN },
	night: {
		colors: ["#9d97ff", "#40339f"],
		symbol: (
			<>
				<path d="M19.6 14.4A8.2 8.2 0 1 1 9.6 4.4a6.6 6.6 0 0 0 10 10Z" fill="var(--a)" />
				<circle cx="17.2" cy="6.6" r="1.5" fill="var(--b)" />
			</>
		)
	}
};

/** What the sky does today. Only mounted when the weather is in use. */
function DayWeather({ night }: { night: boolean }) {
	const [state] = useForecast();
	const today = state.status === "ready" ? lookAhead(state.forecast, Date.now()).days[0] : null;
	if (state.status !== "ready" || !today) return null;
	const Icon = weatherIconForCode(today.code, !night);
	return (
		<span className="day-weather">
			<span className="day-now">
				<Icon size={17} aria-hidden="true" />
				{state.forecast.temperature}°
			</span>
			<span className="day-range">
				{today.min}° / {today.max}°
			</span>
		</span>
	);
}

export interface DayCardProps {
	weather: boolean;
	clock24h: boolean;
	/** Null when reminders are off. */
	reminders: Reminder[] | null;
	onClose: () => void;
}

/** Good morning: the date, the weather and what is left for today. */
export function DayCard({ weather, clock24h, reminders, onClose }: DayCardProps) {
	useTranslation();
	const [now] = useState(() => new Date());
	const part = partOfDay(now);
	const left = reminders && remindersOn(reminders, now).filter(({ at }) => at > now.getTime());
	const time = (at: number) =>
		new Date(at).toLocaleTimeString(getFormatLocale(), {
			hour: "numeric",
			minute: "2-digit",
			hour12: !clock24h
		});
	return (
		<button type="button" className="day" title={t("notch.day.close")} onClick={onClose}>
			<span className="day-flower">
				<BloomBadge look={{ app: { id: part, names: [], petals: "ten", ...FLOWERS[part] } }} />
			</span>
			<span className="day-words" role="status">
				<span className="day-top">
					<span>
						<strong>{t(`notch.day.${greetingOf(now)}`)}</strong>
						<span className="day-date">
							{now.toLocaleDateString(getFormatLocale(), {
								weekday: "long",
								day: "numeric",
								month: "long"
							})}
						</span>
					</span>
					{weather && <DayWeather night={part === "night"} />}
				</span>
				{left && (
					<span className="day-next">
						<Bell size={12} strokeWidth={2.4} aria-hidden="true" />
						<span>
							{left.length ? `${time(left[0].at)} · ${left[0].text}` : t("notch.day.nothing")}
						</span>
						{left.length > 1 && <b>+{left.length - 1}</b>}
					</span>
				)}
			</span>
		</button>
	);
}
