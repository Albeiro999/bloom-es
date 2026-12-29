// The greeting the notch gives once a day, the first time the PC is used.
import { dayKey } from "./reminders";

/** The last day it was given. Without the `bloom-` prefix it stays out of
 * settings.json, exports and profiles. */
export const GREETED_KEY = "day-greeted";

/** Staying up late still belongs to the day before. */
const DAY_STARTS_AT = 4;

export function greetingDay(now: Date): string {
	const day = new Date(now);
	day.setHours(day.getHours() - DAY_STARTS_AT);
	return dayKey(day);
}

export type PartOfDay = "morning" | "afternoon" | "night";

export function partOfDay(now: Date): PartOfDay {
	const hour = now.getHours();
	if (hour < DAY_STARTS_AT || hour >= 19) return "night";
	return hour < 12 ? "morning" : "afternoon";
}

/** What the greeting says: nobody says good evening at 2 in the morning. */
export const greetingOf = (now: Date): PartOfDay | "lateNight" =>
	now.getHours() < DAY_STARTS_AT ? "lateNight" : partOfDay(now);
