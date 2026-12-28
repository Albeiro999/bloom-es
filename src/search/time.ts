// Times typed into the search bar, in Spanish or English: "10 min",
// "temporizador 1 h 30", "recuérdame llamar a Ana mañana a las 6".
import { parseNumber, plain } from "./math";

const HOUR = "h|hr|hrs|hora|horas|hour|hours";
const MINUTE = "m|min|mins|minuto|minutos|minute|minutes";
const SECOND = "s|seg|segs|segundo|segundos|sec|secs|second|seconds";
const DURATION = `(?:\\d[\\d.,]*\\s*(?:${HOUR}|${MINUTE}|${SECOND})(?![a-z])(?:\\s*(?:y|and)?\\s*(?=\\d))?)+(?:\\d{1,2}\\b)?|media hora|half an hour|una hora|an hour`;

/** Seconds in "1 h 30 min", "1h30", "90 s" or "media hora". */
export function parseDuration(input: string): number | null {
	const text = plain(input).trim();
	if (text === "media hora" || text === "half an hour") return 1800;
	if (text === "una hora" || text === "an hour") return 3600;
	const parts = new RegExp(`(\\d[\\d.,]*)\\s*(?:(${HOUR})|(${MINUTE})|(${SECOND}))?(?![a-z])`, "g");
	let total = 0;
	let last = 0;
	let rest = text.replace(/\b(?:y|and)\b/g, " ");
	rest = rest.replace(parts, (_, raw: string, h?: string, m?: string, s?: string) => {
		// A bare number only counts right after hours: "1h30".
		const unit = h ? 3600 : m ? 60 : s ? 1 : last === 3600 ? 60 : Number.NaN;
		last = unit;
		total += parseNumber(raw) * unit;
		return "";
	});
	return rest.trim() === "" && total > 0 && Number.isFinite(total) ? Math.round(total) : null;
}

const TIMER = "temporizador|timer|cuenta atras|countdown";

/** Seconds for "10 min" or "temporizador 10 min"; null when it is not a timer. */
export function parseTimer(input: string): number | null {
	const text = plain(input).trim();
	return parseDuration(
		text.replace(new RegExp(`^(?:(?:${TIMER})\\s*(?:de|en|of|for|in)?|en|in)\\s+`), "")
	);
}

export interface ParsedReminder {
	text: string;
	at: Date;
}

export const WEEKDAYS = [
	"domingo|sunday",
	"lunes|monday",
	"martes|tuesday",
	"miercoles|wednesday",
	"jueves|thursday",
	"viernes|friday",
	"sabado|saturday"
];
/** 0 is Sunday. */
export const weekdayOf = (name: string) =>
	WEEKDAYS.findIndex((names) => names.split("|").includes(name));

const REMIND =
	/^(?:recuerdame|recordame|recordarme|recordar|recuerda|recordatorio|remind me|reminder|remember)\b[\s:]*/;

/** A timer or a reminder asked for without saying when yet: "recuérdame llamar a Ana". */
export function askedWithoutTime(
	input: string
): { kind: "timer" | "reminder"; text: string } | null {
	const original = input.trim();
	const text = plain(original);
	if (new RegExp(`^(?:${TIMER})$`).test(text)) return { kind: "timer", text: "" };
	const start = REMIND.exec(text);
	if (!start) return null;
	const what = original.slice(start[0].length).replace(/^(?:que|to|that)(?:\s+|$)/i, "");
	return { kind: "reminder", text: what };
}

/** Which half of the day an hour is of. */
export const HALF = String.raw`[ap]\.?\s?m\.?|de (?:la )?madrugada|de la (?:manana|tarde|noche)|del medio\s?dia|in the (?:morning|afternoon|evening)`;

/** "despertarme mañana a las 6": nobody means six in the afternoon. */
const WAKING =
	/^(?!.*\b(?:siesta|nap)\b).*\b(?:despert(?!ador)|levantar(?:me|nos|se|te)\b|me levanto\b|madrugar|desayunar|wake\b)/;

/** "llamar a Ana mañana a las 6" → what and when. Null when it says no time.
 * Dates, series and what is only of today ("esta noche") are read by `readDraft`. */
export function parseWhen(original: string, now = new Date()): ParsedReminder | null {
	let text = original;
	// Cuts a phrase out of the text and returns what it matched.
	const cut = (pattern: string) => {
		const match = new RegExp(`(?:^|\\s)(?:${pattern})(?=$|[\\s,.;])`).exec(plain(text));
		if (match) text = `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`;
		return match;
	};

	const within = cut(`(?:en|dentro de|in|within)\\s+(${DURATION})`);
	const inSeconds = within ? parseDuration(within[1]) : null;
	const at = new Date(now);
	if (inSeconds) {
		at.setSeconds(at.getSeconds() + inSeconds);
	} else {
		let days: number | null = null;
		const relative = cut("pasado manana|(?:the )?day after tomorrow") ? 2 : null;
		if (relative) days = relative;
		else {
			// "el examen del viernes el jueves": the day with its article is the one meant.
			const weekday = (times: string) =>
				cut(
					`(?:(?:el|este|proximo|on|this|next)\\s+)${times}(${WEEKDAYS.join("|")})(?:\\s+(?:que viene|proximo))?`
				);
			const named = weekday("+") ?? weekday("*");
			if (named) {
				const next = /proximo|que viene|next/.test(named[0]) ? 7 : 0;
				days = (weekdayOf(named[1]) - now.getDay() + 7) % 7 || next;
			}
		}
		const time =
			cut(`(?:a las?|at|para las?)\\s+(\\d{1,2})(?:[:.h](\\d{2}))?\\s*(${HALF})?`) ??
			cut(`(\\d{1,2})(?::(\\d{2}))\\s*(${HALF})?`) ??
			cut(`(\\d{1,2})()\\s*(${HALF})`);
		if (days === null && cut("manana|tomorrow")) days = 1;
		if (!time && days === null) return null;

		let hour = time ? Number(time[1]) : 9;
		const minute = time?.[2] ? Number(time[2]) : 0;
		if (hour > 23 || minute > 59) return null;
		const half = time?.[3] ?? "";
		const night = /^p|tarde|noche|medio|afternoon|evening/.test(half);
		// "la 1 de la noche" closes its day, as midnight does. "Las 12 de la mañana" is noon.
		const late = half.endsWith("noche") && hour < 6;
		if (night && hour < 12 && !late) hour += 12;
		else if (/^a|madrugada|morning/.test(half) && hour === 12) hour = 0;
		else if (
			time &&
			!half &&
			hour >= 1 &&
			hour < 12 &&
			!time[1].startsWith("0") &&
			!WAKING.test(plain(original))
		) {
			// "a las 6" with no am/pm: the next one to come, or the afternoon one
			// for the small hours of another day.
			const passed = hour * 60 + minute <= now.getHours() * 60 + now.getMinutes();
			if (
				days === null
					? passed && hour * 60 + 720 + minute > now.getHours() * 60 + now.getMinutes()
					: hour < 7
			)
				hour += 12;
		}
		at.setHours(hour, minute, 0, 0);
		if (days !== null) at.setDate(at.getDate() + days + (late ? 1 : 0));
		// The day of the week that is today: the next one.
		if (at <= now) at.setDate(at.getDate() + (days === null ? 1 : 7));
	}
	const label = text
		.replace(/\s+/g, " ")
		.replace(/^[\s,.;:]*(?:que|to|that)\s+/i, "")
		.replace(/[\s,.;:]+$/, "")
		.trim();
	return { text: label, at };
}
