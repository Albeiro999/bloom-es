import { memo, useSyncExternalStore } from "react";
import { getFormatLocale, t, useTranslation } from "../i18n";
import { ClockFace, type ClockFaceId } from "./ClockFace";

const minuteOf = (date: Date) => Math.floor(date.getTime() / 60_000);

let now = new Date();
let timer: number | undefined;
const watching = new Set<() => void>();

const look = () => {
	const next = new Date();
	if (minuteOf(next) === minuteOf(now)) return;
	now = next;
	for (const tell of watching) tell();
};

/** One look a second for everything that shows the time, and news only when the minute
 * changes. Every second, not at the next minute: a PC that slept is late for that one. */
function watchMinute(tell: () => void) {
	watching.add(tell);
	if (watching.size === 1) {
		look();
		timer = window.setInterval(look, 1000);
	}
	return () => {
		watching.delete(tell);
		if (watching.size === 0) clearInterval(timer);
	};
}

const useMinute = () => useSyncExternalStore(watchMinute, () => now);
/** Changes at midnight, also after a night asleep. */
export const useToday = () => useSyncExternalStore(watchMinute, () => now.toDateString());

const timeText = (date: Date, hour24: boolean) =>
	date.toLocaleTimeString(getFormatLocale(), {
		hour: "2-digit",
		minute: "2-digit",
		hour12: !hour24
	});

/** The time in the pill. */
export const NotchClock = memo(function NotchClock({
	face,
	hour24
}: {
	face: ClockFaceId;
	hour24: boolean;
}) {
	useTranslation();
	const date = useMinute();
	if (face !== "classic") return <ClockFace face={face} hour24={hour24} now={date} />;
	const time = timeText(date, hour24);
	// "11:46 a. m.": the figures lead, what follows them is smaller.
	const [, figures, period] = /^(\d[\d:.]*)\s+(\D+)$/.exec(time) ?? [undefined, time];
	return (
		<>
			{figures}
			{period && <small>{period}</small>}
		</>
	);
});

/** What a screen reader calls the Island, for its `aria-labelledby`. */
export const IslandName = memo(function IslandName({
	id,
	hour24
}: {
	id: string;
	hour24: boolean;
}) {
	useTranslation();
	return (
		<span id={id} hidden>
			{t("notch.status.island", { time: timeText(useMinute(), hour24) })}
		</span>
	);
});
