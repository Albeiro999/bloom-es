// Reminders shown in the notch. Kept as one JSON setting, soonest first.
import { getFormatLocale, getLocale, t } from "./i18n";
import { namesForeignDay, sayInKnownWords } from "./reminderWords";
import { plain } from "./search/math";
import { askedWithoutTime, HALF, parseWhen, WEEKDAYS, weekdayOf } from "./search/time";

export interface Reminder {
	id: string;
	text: string;
	/** Unix ms. */
	at: number;
	/** How it repeats, see `EVERY`. */
	every?: string;
}

/** "minutes 480", "days 15 8:00" (every so many, from `at`), "week 12345 8:00,20:00"
 * (0 is Sunday) or "months 1 31 8:00" (every so many, on that day). The times and
 * the day are kept here because `at` can lose them: in a month without a 31st, or
 * when the clocks change. */
const CLOCK = "(?:1?\\d|2[0-3]):[0-5]\\d";
const EVERY = new RegExp(
	`^(?:minutes (?<minutes>[1-9]\\d{0,5})|(?:days (?<days>[1-9]\\d{0,3})|week (?<week>[0-6]{1,7})|months (?<months>[1-9]\\d{0,4}) (?<date>[1-9]|[12]\\d|3[01])) (?<times>${CLOCK}(?:,${CLOCK})*))$`
);

export const REMINDERS_KEY = "bloom-reminders";
export const REMINDERS_MAX = 100;
export const REMINDER_TEXT_MAX = 200;

/** Reads the saved list; anything unexpected is left out. */
export function readReminders(raw: string | null): Reminder[] {
	try {
		const parsed: unknown = JSON.parse(raw ?? "[]");
		if (!Array.isArray(parsed)) return [];
		return parsed
			.filter(
				(item): item is Reminder =>
					typeof item?.id === "string" &&
					typeof item.text === "string" &&
					item.text.trim() !== "" &&
					Number.isFinite(item.at)
			)
			.map(({ id, text, at, every }) => ({
				id,
				text: text.slice(0, REMINDER_TEXT_MAX),
				at,
				...(EVERY.test(every ?? "") && { every })
			}))
			.sort((a, b) => a.at - b.at)
			.slice(0, REMINDERS_MAX);
	} catch {
		return [];
	}
}

/** Adds or replaces (same id) a reminder, keeping the order. */
export function putReminder(list: readonly Reminder[], reminder: Reminder): Reminder[] {
	return [...list.filter((item) => item.id !== reminder.id), reminder].sort((a, b) => a.at - b.at);
}

/** Done: one that repeats goes on to its next date, any other leaves the list. */
export function doneReminder(
	list: readonly Reminder[],
	reminder: Reminder,
	now: number
): Reminder[] {
	return reminder.every
		? putReminder(list, { ...reminder, at: nextTime(reminder, now) })
		: list.filter((item) => item.id !== reminder.id);
}

/** Put off for some minutes. One that repeats goes on as it was and this time is
 * kept apart, while there is room for one more. */
export function snoozeReminder(
	list: readonly Reminder[],
	reminder: Reminder,
	minutes: number,
	now: number
): Reminder[] {
	const at = now + minutes * 60_000;
	if (!reminder.every || list.length >= REMINDERS_MAX)
		return putReminder(list, { ...reminder, at });
	const once = { id: crypto.randomUUID(), text: reminder.text, at };
	return putReminder(doneReminder(list, reminder, now), once);
}

/** The ones to show now, the last to come first: one left there does not hide the next. One
 * that repeats goes on to the last of its times gone by: "a las 8 y a las 20" rings at eight
 * in the evening too. */
export function dueReminders(list: readonly Reminder[], now: number): Reminder[] {
	return list
		.filter((item) => item.at <= now)
		.map((item) => {
			if (!item.every) return item;
			let { at } = item;
			// Only those of today: what was left for days shows once.
			let next = nextTime(item, now, Math.max(at, startOfDay(now) - 1));
			for (; next <= now; next = nextTime(item, now, next)) at = next;
			return { ...item, at };
		})
		.sort((a, b) => b.at - a.at);
}

/** Local calendar day, to group reminders under the calendar's days. */
export function dayKey(date: Date): string {
	return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

export function remindersOn(list: readonly Reminder[], day: Date): Reminder[] {
	const key = dayKey(day);
	return list.filter((item) => dayKey(new Date(item.at)) === key);
}

/** Midnight (local time) of the day a moment falls on: the calendar's days. */
export const startOfDay = (at: number | Date) => new Date(at).setHours(0, 0, 0, 0);

const atHour = (day: number | Date, hour: number, minute = 0) =>
	new Date(day).setHours(hour, minute, 0, 0);

const addDays = (day: number, days: number) => {
	const date = new Date(day);
	return date.setDate(date.getDate() + days);
};

type Repeating = Pick<Reminder, "at" | "every">;

/** The times of the day it reminds at, on the day of `at`. */
function timesOf({ at, every = "" }: Repeating): number[] {
	const { times } = EVERY.exec(every)?.groups ?? {};
	if (!times) return [at];
	return times.split(",").map((time) => {
		const [hour, minute] = time.split(":").map(Number);
		return atHour(at, hour, minute);
	});
}

/** The same day some months later, or another one of that month: its last one, if
 * it is shorter. */
const addMonths = (from: number, months: number, day = new Date(from).getDate()) => {
	const date = new Date(from);
	const month = date.getMonth() + months;
	const last = new Date(date.getFullYear(), month + 1, 0).getDate();
	return new Date(date.getFullYear(), month, Math.min(day, last)).getTime();
};

/** When a reminder that repeats comes next. Always after now, so one left behind
 * for days reminds once. */
export function nextTime({ at, every = "" }: Repeating, now: number, after = Math.max(at, now)) {
	const how = EVERY.exec(every)?.groups;
	if (!how || !Number.isFinite(after)) return NaN;
	if (how.minutes) {
		const step = Number(how.minutes) * 60_000;
		return at + (Math.floor((after - at) / step) + 1) * step;
	}
	for (let i = 0; ; i++) {
		/** The days it may fall on. */
		const day = how.week
			? addDays(startOfDay(after), i)
			: how.days
				? addDays(startOfDay(at), i * Number(how.days))
				: addMonths(at, i * Number(how.months), Number(how.date));
		if (how.week && !how.week.includes(String(new Date(day).getDay()))) continue;
		const next = timesOf({ at: day, every }).find((time) => time > after);
		if (next) return next;
	}
}

/** "Todos los días", "El 5 de cada mes", "Cada 8 horas". With `clock`, the times it
 * reminds at too: "De lunes a viernes, 8:00, 20:00". */
export function everyText(reminder: Repeating, clock?: (at: number) => string): string {
	const how = EVERY.exec(reminder.every ?? "")?.groups ?? {};
	const days = daysText(how, reminder.at);
	return clock ? [days, ...timesOf(reminder).map(clock)].join(", ") : days;
}

function daysText(how: Partial<Record<string, string>>, at: number): string {
	const lapse = (n: number, unit: string) => {
		const format = { style: "unit", unit, unitDisplay: "long" } as const;
		const what = new Intl.NumberFormat(getFormatLocale(), format).format(n);
		// "Cada hora"
		return t("notch.reminders.every", { what: what.replace(/^1\s/, "") });
	};
	const n = Number(how.minutes ?? how.days ?? how.months);
	if (how.minutes) {
		// "Cada 8 horas", "Cada 1,5 horas", "Cada 45 minutos"
		return n >= 60 && n % 30 === 0 ? lapse(n / 60, "hour") : lapse(n, "minute");
	}
	if (how.days) return n % 7 === 0 ? lapse(n / 7, "week") : lapse(n, "day");
	if (n === 1) return t("notch.reminders.everyMonth", { day: Number(how.date) });
	if (n === 12) {
		// 2028 has a 29 February.
		const day = new Date(2028, new Date(at).getMonth(), Number(how.date));
		const format = { day: "numeric", month: "long" } as const;
		return t("notch.reminders.everyYear", {
			day: day.toLocaleDateString(getFormatLocale(), format)
		});
	}
	if (how.months) return n % 12 === 0 ? lapse(n / 12, "year") : lapse(n, "month");
	const name = (day: number, weekday: "long" | "short") =>
		// 1 February 2026 is a Sunday.
		new Date(2026, 1, 1 + day).toLocaleDateString(getFormatLocale(), { weekday });
	const days = [1, 2, 3, 4, 5, 6, 0].filter((day) => how.week?.includes(String(day)));
	const [first, last] = [days[0], days[days.length - 1]];
	if (days.length === 7) return t("notch.reminders.everyDay");
	if (days.length === 1) return t("notch.reminders.every", { what: name(first, "long") });
	if (days.length > 2 && (last - first + 7) % 7 === days.length - 1)
		return t("notch.reminders.everyRange", { from: name(first, "long"), to: name(last, "long") });
	return days.map((day) => name(day, "short")).join(", ");
}

export interface Draft {
	/** What to remember, without the words that say when. */
	text: string;
	/** Unix ms; null while the text says no time. */
	at: number | null;
	every?: string;
	/** Where the input says when, to light it up while typing. */
	said: [start: number, end: number][];
}

const WEEKDAY = WEEKDAYS.join("|");
const MONTHS = [
	"enero|ene|january|jan",
	"febrero|feb|february",
	"marzo|mar|march",
	"abril|abr|april|apr",
	"mayo|may",
	"junio|jun|june",
	"julio|jul|july",
	"agosto|ago|august|aug",
	"septiembre|setiembre|sept|sep|set|september",
	"octubre|oct|october",
	"noviembre|nov|november",
	"diciembre|dic|december|dec"
].map((names) => names.split("|"));
const MONTH = MONTHS.flat().join("|");
const NUMBER = "(\\d{1,2})(?:st|nd|rd|th|ro|°|º)?";
const YEAR = "(?:,?\\s+(?:del?\\s+)?(\\d{4}))?";
/** "el lunes 28": the day of the week adds nothing to the date. */
const ON = `(?:(?:para|el|on|the|dia|${WEEKDAY}),?\\s+)`;
/** "30/12", "5/1/2027". On its own it is a date only when it cannot be a fraction:
 * with a year or a number over 12, and "24/7" is neither. */
const SLASH = "(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?";
const NOT_MONTH = "(?:1[3-9]|2\\d|3[01])";
/** "dentista 5/1 a las 10", "05/01": with an hour next to it, or a zero, it is one too.
 * "Tomar 1/2 a las 8" is not. */
const DATED = `(?!1/[2-4]\\b|3/4\\b)(?:0\\d/|\\d+/0|\\d+/\\d+,?\\s+(?:(?:a|para) las?|at|\\d+(?::\\d|\\s?[ap]\\.?\\s?m\\b)))`;
const SURE_DATE = `(?!24/7(?![\\d/]))(?=\\d+/\\d+/|${NOT_MONTH}/(?:0?[1-9]|1[0-2])(?!\\d)|${DATED})`;
/** "cuota 3/12", "dosis 2/3 a las 10", "llave 3/8": one of so many, or a size. */
const COUNTED =
	/\b(?:cuotas?|dosis|vacunas?|sesion(?:es)?|modulos?|leccion(?:es)?|unidad(?:es)?|cap(?:itulos?)?|episodios?|clases?|partes?|etapas?|nivel|lotes?|tall[ae]s?|llaves?|mechas?|temporada|serie|season|dose|episode|lesson|module|unit|chapter|class|part|session|level|stage|size|wrench)$/;
/** "presión 12/8 a las 9" */
const PRESSURE = /\b(?:presion|bp|blood pressure)$/;
/** "3/24" is a date only in English. In Spanish it is "la cuota 3/24". */
const SURE_US_DATE = `(?=(?:0?[1-9]|1[0-2])/${NOT_MONTH})`;

/** Numbers written out: "en dos semanas", "a las ocho". */
const COUNTS: Record<string, number> = {
	un: 1,
	una: 1,
	a: 1,
	an: 1,
	quince: 15,
	fifteen: 15,
	veinte: 20,
	twenty: 20,
	veinticinco: 25,
	treinta: 30,
	thirty: 30,
	cuarenta: 40,
	forty: 40
};
for (const words of [
	"uno dos tres cuatro cinco seis siete ocho nueve diez once doce",
	"one two three four five six seven eight nine ten eleven twelve"
])
	words.split(" ").forEach((word, i) => (COUNTS[word] = i + 1));
const COUNT = Object.keys(COUNTS).join("|");
const count = (word: string) => COUNTS[word] ?? Number(word);
const SPAN = "minutos?|horas?|dias?|semanas?|mes|meses|minutes?|hours?|days?|weeks?|months?";

/** Keeps some words together, out of what is read (a word joiner is no space). */
const GLUE = "\u2060";

/** What "por la tarde" and the like mean when the text gives no hour. */
const PARTS = {
	madrugada: 4,
	manana: 9,
	morning: 9,
	tarde: 15,
	afternoon: 15,
	noche: 21,
	evening: 21,
	night: 21
};
const PART = Object.keys(PARTS).join("|");
/** The same, for `parseWhen`. */
const HALVES: Record<number, string> = {
	4: "de la madrugada",
	9: "de la manana",
	15: "de la tarde",
	21: "de la noche"
};

/** The text says its own day, so the one picked in the calendar does not apply. */
const SAYS_DAY = new RegExp(
	`\\b(?:tomorrow|(?<!de la )manana|${WEEKDAY})\\b|\\b(?:en|dentro de|in|within) (?:\\d|media|una|half|an)`
);

/** Next time that day of the month comes, today included; NaN when it never does. */
function nextDate(today: number, day: number, month?: number, year?: number): number {
	const from = new Date(today);
	for (let i = 0; i < (year ? 1 : 12); i++) {
		const date =
			month === undefined
				? new Date(from.getFullYear(), from.getMonth() + i, day)
				: new Date((year ?? from.getFullYear()) + i, month, day);
		const exists = date.getDate() === day && date.getMonth() === (month ?? date.getMonth());
		if (exists && (date.getTime() >= today || year)) return date.getTime();
	}
	return NaN;
}

/** Takes a phrase out of the text, or writes it as `by` says: null leaves that one alone. */
type Cut = (
	pattern: string,
	by?: (match: RegExpExecArray) => string | null
) => RegExpExecArray | null;

/** An hour said in full: "a las 19", "at 3". "At 5th avenue" is not one. */
const CLOCK_SAID = /\b(?:(?:a|para) las?|at)\s+(?!\d+(?:st|nd|rd|th)\b)\d/;
/** "cada lunes 8", "lunes y miércoles 19 y media": the hour, after the days of a series. */
const THEN = "(2[0-3]|1?\\d)(?=$|\\s+y\\s+(?:media|cuarto)\\b)";
/** What is paid, or comes, on a day of the month: "pagar todos los días 5". */
const PAID =
	/\b(?:pag|pay\b|cobr|deposit|transfer|abon|venc|alquiler|renta\b|cuota|factura|recibo|tarjeta|expensas|sueldo|nomina|mensual|colegiatura|hipoteca|prestamo|credito|seguro|impuesto|iva\b|internet|aniversario)/;
/** What is counted by a word that is not a plural: "2 kg", "20 mil", "30 min". */
const UNIT = "kg|gr?|lbs?|oz|km|cm|mm?|lts?|l|ml|min|mil|bs|pack|people";
/** The days of the week cut short, in Spanish. "Mar" is also March and the sea. */
const SHORT_DAYS: Record<string, string> = {
	lun: "lunes",
	mie: "miércoles",
	jue: "jueves",
	vie: "viernes",
	sab: "sábado",
	dom: "domingo"
};

/** Takes out how it repeats: every so many minutes, days or months, or on some days
 * of the week ("" is the one it starts on). */
function cutRepeat(take: Cut): [unit: "minutes" | "days" | "week" | "months", of: string] | null {
	// "la misa de los domingos" is a name. "a las 8 de cada día" is not.
	const cut: Cut = (pattern, by) =>
		take(
			`(?:(?<=(?:\\d|media|cuarto|${COUNT}|manana|tarde|noche|[ap]\\.?m\\.?) )de |(?<!\\b(?:de|of)(?: todos)?(?: los| the)? ))(?:${pattern})`,
			by
		);
	take(
		`each(?=\\s+(?:day|week|month|year|morning|afternoon|evening|night|${WEEKDAY})s?\\b)`,
		() => "every"
	);
	cut("(cada|every)\\s+(?:media hora|half (?:an )?hour)", (m) => `${m[1]} 30 min`);
	const lapse = cut(
		`(?:cada|every)\\s+(?:([1-9]\\d{0,3}|${COUNT})\\s*(?:(hs?|hrs?|horas?|hours?)|mins?|minutos?|minutes?)|hora|hour)`
	);
	if (lapse) return ["minutes", String(count(lapse[1] ?? "1") * (lapse[1] && !lapse[2] ? 1 : 60))];
	const span = cut(
		`(?:cada|every)\\s+([1-9]\\d{0,2}|${COUNT})\\s+(?:(dias?|days?)|(semanas?|weeks?)|(mes|meses|months?)|anos?|years?)`
	);
	if (span) {
		if (span[2] || span[3]) return ["days", String(count(span[1]) * (span[3] ? 7 : 1))];
		return ["months", String(count(span[1]) * (span[4] ? 1 : 12))];
	}
	if (cut("(?:un )?dia por medio|every other day")) return ["days", "2"];
	if (
		cut("cada ano|todos los anos|every year|yearly") ??
		take(`(?<=(?:${MONTH})\\s)(?:de cada ano|of every year)`) ??
		cut(
			`(?:cada|todos los|every)(?=\\s+(?:${NUMBER}\\s+(?:de\\s+)?(?:${MONTH})|(?:${MONTH})\\s+${NUMBER})\\b)`
		)
	)
		return ["months", "12"];

	const workdays =
		"(?:cada dia|(?:todos )?los dias) (?:de semana(?! santa)|habil(?:es)?|laborables?)|entre semana|(?:on )?weekdays|every weekday";
	if (cut(workdays)) return ["week", "12345"];
	const range = cut(
		`(?:(?:todos los dias|cada dia|every day)\\s+)?(?:(?:de|from|every)\\s+)?(${WEEKDAY})\\s+(?:a|to|through)\\s+(${WEEKDAY})(?:\\s+${THEN})?`,
		(m) => (m[3] ? `a las ${m[3]}` : "")
	);
	if (range) {
		const from = weekdayOf(range[1]);
		const days = ((weekdayOf(range[2]) - from + 7) % 7) + 1;
		return ["week", "01234560123456".slice(from, from + days)];
	}
	if (
		// "cada día 5 pagar" is every month. "Cada día 2 pastillas" and "cada día 8 pm" are not.
		cut(
			"(?:todos los dias|cada dia)(?!\\s+\\d{1,2}(?=$|[,;]|\\s+(?:y|a|por|en(?!\\s+ayunas)|del?(?!\\s+la)|[a-z]+[aei]r)\\b))|a diario|diariamente|every ?day|(?<!\\b(?:the|a|my|our|your) )daily|(?:una|1) vez (?:al|por) dia|once a day|(?:(?:[2-9]|dos|tres|cuatro) veces (?:al|por) dia|twice a day)(?=.* \\d)"
		) ??
		cut(`(?:todas las|cada|every)\\s+(${PART})s?(?!\\s+de\\b)`, (m) => `por la ${m[1]}`)
	)
		return ["week", "0123456"];
	if (cut("(?:cada|todos los|los|every|on) (?:fin(?:es)? de semana|weekends?)"))
		return ["week", "06"];
	const named = cut(
		`(?:(?:cada|todos los|(?<!\\bde )los|every)\\s+|(?:on\\s+)?(?=(?:sabado|domingo|[a-z]+day)s\\b|(?<!\\b(?:el|este|del) )(?:${WEEKDAY})s?(?:,|,? y|,? and|)\\s+(?:${WEEKDAY})s?\\b))((?:${WEEKDAY})s?(?:(?:,|,? y|,? and|)\\s+(?:(?:los|cada|every)\\s+)?(?:${WEEKDAY})s?)*)(?:\\s+(?:(?:de\\s+)?(${PART})(?!\\s+de\\b)|${THEN}))?`,
		(m) => (m[2] ? `por la ${m[2]}` : m[3] ? `a las ${m[3]}` : "")
	);
	if (named) {
		const days = WEEKDAYS.map((names, day) => (new RegExp(names).test(named[1]) ? day : ""));
		return ["week", days.join("")];
	}
	if (
		cut(
			"cada semana(?! santa)|todas las semanas|every week|(?:una|1) vez (?:a la|por) semana|once a week"
		)
	)
		return ["week", ""];

	cut(
		`(?:(?:(?:todos )?los|cada|el|on the|the)\\s+)?(?:dias?\\s+)?${NUMBER}\\s+(?:de (?:cada mes|todos los meses)|of every month)|(?:todos los|cada)\\s+dias?\\s+${NUMBER}(?:\\s+del mes)?`,
		(m) => `el ${m[1] ?? m[2]} cada mes`
	);
	return (
		cut(
			"(?<!\\b(?:de|of) )(?:cada mes|todos los meses|every month|(?:una|1) vez (?:al|por) mes|once a month)"
		) && ["months", "1"]
	);
}

/** Where the words of `input` that are not in `label` are. The label goes in the
 * same order, and the time is mostly at the end: compared backwards. */
function saidRanges(input: string, label: string): Draft["said"] {
	const bare = (word = "") => word.replace(/^[\s,.;:]+|[\s,.;:]+$/g, "");
	const kept = label.split(/\s+/);
	const said: Draft["said"] = [];
	let joined = false;
	for (const word of [...input.matchAll(/\S+/g)].reverse()) {
		if (kept.length && bare(word[0]) === bare(kept[kept.length - 1])) {
			kept.pop();
			joined = false;
		} else {
			if (joined) said[0][0] = word.index;
			else said.unshift([word.index, word.index + bare(word[0]).length]);
			joined = true;
		}
	}
	return said;
}

/** Making them costs more than using them, and each key typed reads the text again. */
const phrases = new Map<string, RegExp>();
const phraseOf = (pattern: string) => {
	let phrase = phrases.get(pattern);
	if (!phrase) {
		phrase = new RegExp(`(?:^|\\s)(?:${pattern})(?=$|[\\s,;]|\\.(?!\\d))`, "g");
		phrases.set(pattern, phrase);
	}
	return phrase;
};

/**
 * Reads "pagar la luz el 5 de enero a las 10". On top of what `parseWhen` knows
 * it takes dates ("el 28", "january 5"), spans ("en 3 días"), parts of the day
 * ("mañana por la tarde", "esta noche") and what repeats ("los lunes", "cada 8
 * horas"). `picked` is the day chosen in the calendar, for a text that says no day.
 */
export function readDraft(input: string, now: Date, picked: number | null = null): Draft {
	if (!input.trim()) {
		const later = picked !== null && picked > startOfDay(now);
		return { text: "", at: later ? atHour(picked, 9) : null, said: [] };
	}
	const asked = askedWithoutTime(input);
	const request = asked?.kind === "reminder" ? asked.text : input.trim();
	// "alas 8", "a las8"
	let text = request.replace(/(^|\s)(a|para)\s?(las?)\s?(?=\d)/gi, "$1$2 $3 ");
	const cut: Cut = (pattern, by = () => "") => {
		for (const match of plain(text).matchAll(phraseOf(pattern))) {
			const words = by(match);
			if (words === null) continue;
			const rest = text.slice(match.index + match[0].length);
			text = `${text.slice(0, match.index)} ${words}${rest}`;
			return match;
		}
		return null;
	};
	// All of them, for "a las ocho y a las veinte".
	const cutAll: Cut = (pattern, by) => {
		while (cut(pattern, by));
		return null;
	};
	const restOf = (match: RegExpExecArray) => plain(text).slice(match.index + match[0].length);
	/** Written another way to read it: what stays in the name goes back to how it was typed. */
	const typed: [ours: string, theirs: string][] = [];
	const write = (m: RegExpExecArray, ours: string) => {
		typed.push([ours, text.slice(m.index, m.index + m[0].length).trim()]);
		return ours;
	};
	const today = startOfDay(now);
	/** "misa domingo 11": that Sunday is not an 11th. */
	const isOff = (weekday: string | undefined, date: number) =>
		weekday !== undefined && new Date(nextDate(today, date)).getDay() !== weekdayOf(weekday);
	const weekdayIn = (m: RegExpExecArray) => new RegExp(WEEKDAY).exec(m[0])?.[0];
	/** "el lunes 2 kilos de pan", "1 kilo": how many, not when. "El viernes 1 con Ana" is when. */
	const isCount = (m: RegExpExecArray, n: number) =>
		new RegExp(
			n === 1
				? "^\\s+(?!(?:al?|con|en|del?|por|para|y|o|el|la|hs?|[ap]m|at|with|in|on|and|to|the)\\b)[a-z]"
				: `^\\s+(?:[a-z]+s|${UNIT})\\b`
		).test(restOf(m));
	const raw = (m: RegExpExecArray) => text.slice(m.index, m.index + m[0].length);
	sayInKnownWords(
		getLocale(),
		(pattern, by) =>
			cutAll(pattern, (m) => {
				const ours = by(m);
				return ours === null || plain(ours) === m[0].trim() ? null : write(m, ours);
			}),
		raw
	);
	if (!SAYS_DAY.test(plain(text)) && namesForeignDay(text))
		return { text: request.charAt(0).toLocaleUpperCase() + request.slice(1), at: null, said: [] };
	if (getLocale() === "es") {
		// "Llamar a Dom", "a dom." (a domicilio), "Dom Pérignon" and "SAB de CV" are not days.
		const short = Object.keys(SHORT_DAYS).join("|");
		cutAll(
			`(?<!\\b(?:la|(?<!\\b(?:${WEEKDAY}|${short}|mar|\\d\\S*) )a) )(${short})\\.?(?!\\s+(?:perignon|de\\s+(?!la\\b|\\d)))`,
			(m) => write(m, SHORT_DAYS[m[1]])
		);
		// "mar y jue", "gimnasio mar 19hs". "El mar a las 7", "5 mar a las 10", "viaje al mar
		// sábado", "viernes Mar del Plata" and "llamar a Mar a las 5" are not Tuesday.
		const beside = "(?:,|,? y| a|)";
		cut(
			`(?<=\\b(?:${WEEKDAY})${beside} )mar(?! del?\\b)|(?<!\\b(?:\\d+|el|la|al?|del?|con|en|para|por|primero) )mar(?=${beside} (?:${WEEKDAY})\\b| \\d{1,2}(?:[:.]\\d\\d|\\s?hs?)| a las?\\b)`,
			(m) => write(m, "martes")
		);
	}
	// "el primer lunes de cada mes" cannot be kept: better to ask than the 28th of each month.
	// Nor can "los lunes 14hs y los miércoles 16hs", as one.
	const dayAndHour = `(?:${WEEKDAY})s?\\s+(?:(?:a las?|at)\\s+\\d\\S*(?:\\s?hs?)?|\\d{1,2}[:.]\\d\\d(?:\\s?hs?)?|\\d{1,2}\\s?(?:hs?|[ap]m))`;
	// "sábado 20 o domingo 18", when they are not those dates.
	const pair = new RegExp(
		`(\\b(?:${WEEKDAY}) (?:a|to) )?\\b(${WEEKDAY})s?\\s+${NUMBER},?\\s+(?:y|o|and|or)\\s+(?:(?:el|los|on)\\s+)?(${WEEKDAY})s?\\s+${NUMBER}(?=$|[\\s,.;])`
	).exec(plain(text));
	if (
		(pair && (pair[1] || isOff(pair[2], +pair[3]) || isOff(pair[4], +pair[5]))) ||
		new RegExp(
			`\\b(?:primer|segundo|tercer|cuarto|ultimo|first|second|third|fourth|last) (?:${WEEKDAY}) .*\\b(?:mes|month|${MONTH})\\b|\\b(?:mes|month) .*\\b(?:primer|ultimo|first|last) (?:${WEEKDAY})\\b|\\b${dayAndHour},?\\s+(?:y|and)\\s+(?:(?:los|el|on)\\s+)?${dayAndHour}(?=$|[\\s,.;])`
		).test(plain(text))
	)
		return { text: request.charAt(0).toLocaleUpperCase() + request.slice(1), at: null, said: [] };
	// "de 3 a 4 pm", "entre 14 y 16 hs", "14:00-16:00", "del 5 al 10 de enero": it is when it
	// starts. The words stay.
	const stays = (m: RegExpExecArray) =>
		text
			.slice(m.index, m.index + m[0].length)
			.trim()
			.replace(/\s+/g, GLUE);
	const edge = "(2[0-4]|[01]?\\d)((?:[:.][0-5]\\d)?)";
	cut(
		`(?:(?:de|desde las?|from|entre(?: las)?|between)\\s+|(?<!\\b(?:cada|en|por|durante|every|in|for) ))${edge}(?:\\s?(?:${HALF}|hs?))?\\s*(?:a|hasta las?|to|-|(?<=\\b(?:entre|between) .*)(?:y(?: las)?|and))\\s*${edge}(?:\\s?(${HALF})|\\s?hs?|(?<=:\\d\\d)|(?<=\\b(?:${WEEKDAY})s? \\d{1,2} (?:a|to) \\d{1,2}))`,
		(m) => {
			// "jueves 9 a 12": hours, when that Thursday is not a 9th.
			const bare = /\d (?:a|to) \d{1,2}$/.test(m[0]);
			const weekday = new RegExp(`(?:${WEEKDAY})(?=s?$)`).exec(plain(text).slice(0, m.index))?.[0];
			const more = /^\s*(?:,|y|and)\s+\d/.test(restOf(m));
			if (bare && (more || !isOff(weekday, +m[1]) || isCount(m, +m[3]))) return null;
			// "abre de 9 a 16hs, ir a las 10": the hour is the other one.
			if (CLOCK_SAID.test(plain(text).slice(0, m.index) + restOf(m))) return stays(m);
			const [from, to] = [Number(m[1]), Number(m[3])];
			let half = m[5] ?? (from < 12 && to >= 12 ? "am" : "");
			// "de 11 a 1 pm" starts in the morning, and "de 10 a 2 am" at night.
			if (m[5] && from % 12 >= to % 12 && !half.includes("noche"))
				half = /^p|tarde|medio|afternoon|evening/.test(half) ? "am" : to % 12 ? "pm" : "";
			return `${stays(m)} a las ${m[1]}${m[2]} ${half}`;
		}
	);
	cut(
		`del?\\s+${NUMBER}\\s+al?\\s+${NUMBER}\\s+de\\s+(${MONTH}|cada mes)`,
		(m) => `${stays(m)} el ${m[1]} de ${m[3]}`
	);
	// "torneo sáb 2 y dom 3" and "camping vie 8 a dom 10" too, if they are those dates.
	cut(
		`(?:(?:del?|from)\\s+(?:${WEEKDAY})\\s+${NUMBER}\\s+(?:al?|to)\\s+(?:(?:${WEEKDAY})\\s+)?|(?:${WEEKDAY})\\s+${NUMBER}\\s+(?:y|o|al?|and|or|to)\\s+(?:(?:el|on)\\s+)?(?:${WEEKDAY})\\s+)${NUMBER}(?:\\s+de\\s+(${MONTH}))?`,
		(m) =>
			m[2] && !m[4] && isOff(weekdayIn(m), +m[2])
				? null
				: `${stays(m)} el ${m[1] ?? m[2]}${m[4] ? ` de ${m[4]}` : ""}`
	);
	/** The day "5/1" is. In English ("on", "monday") the month goes first, unless it cannot be one. */
	const slashed = (m: RegExpExecArray) => {
		const english = m[1] ? /on|day/.test(m[1]) : getLocale() === "en";
		const [a, b] = [+m[2], +m[3]];
		const [date, month] = b > 12 || (english && a <= 12) ? [b, a] : [a, b];
		const year = m[4] && +m[4].padStart(4, "20");
		return nextDate(today, date, month - 1, year || undefined);
	};
	// "15-02-2027", "2027-02-15". "22-33-4455" and "1234-11-05" are a phone and an order.
	const inYears = (year: string) =>
		+year >= now.getFullYear() - 1 && +year <= now.getFullYear() + 20;
	cut("()(\\d{1,2})-(\\d{1,2})-(\\d{4})", (m) =>
		inYears(m[4]) && slashed(m) ? write(m, `${m[2]}/${m[3]}/${m[4]}`) : null
	);
	cut("(\\d{4})-(\\d{1,2})-(\\d{1,2})", (m) => {
		if (!inYears(m[1]) || !nextDate(today, +m[3], +m[2] - 1, +m[1])) return null;
		const [first, second] = getLocale() === "en" ? [m[2], m[3]] : [m[3], m[2]];
		return write(m, `${first}/${second}/${m[1]}`);
	});
	// Ways of saying a time that `parseWhen` does not know, in the ones it does.
	const minutes = (word: string) =>
		({ media: 30, half: 30, cuarto: 15, quarter: 15 })[word] ?? count(word);
	cut(
		`(en|dentro de|in|within|cada|every)\\s+(?:(\\d{1,2}|${COUNT})\\s*)?(?:hs?|hrs?|horas?|hours?)\\s+(?:y|and a) (media|cuarto|half|quarter)`,
		(m) => `${m[1]} ${count(m[2] ?? "1") * 60 + minutes(m[3])} min`
	);
	cut(
		`(en|dentro de|in|within)\\s+(${COUNT})\\s+(${SPAN})`,
		(m) => `${m[1]} ${count(m[2])} ${m[3]}`
	);
	cutAll(`((?:a|para) las?)\\s+(${COUNT})`, (m) => `${m[1]} ${count(m[2])}`);
	cut(`(?:at\\s+)?(\\d{1,2}|${COUNT})\\s+o.?\\s?clock`, (m) => `at ${count(m[1])}`);
	cutAll(
		"((?:a|para) las?\\s+\\d{1,2}(?:[:.]\\d{2})?)\\s?(?:hs?|hrs?|horas|en punto)",
		(m) => m[1]
	);
	const clock = "(?:2[0-4]|[01]?\\d)(?:[:.][0-5]\\d)?";
	// "pastilla todos los días 8 y 20 hs": the hours. "Cada día 5" and "pagar todos los días 5"
	// are the 5th of each month.
	cut(
		`(todos los dias|cada dia)\\s+(${clock}(?:(?:,|,? y|)\\s+${clock})*)(?:\\s?(hs?|hrs?|horas)|\\s+en punto|(?=\\s+y\\s+(?:media|cuarto)\\b)|($|(?=\\s+en ayunas)))`,
		(m) => {
			const hours = m[2].match(/\d+(?:[:.]\d+)?/g)!;
			// "estudiar todos los días 2 hs" is for how long.
			if (m[3] && hours.length === 1) return null;
			const monthly = m[1] === "cada dia" || parseInt(hours[0]) < 6 || PAID.test(plain(text));
			if (m[4] === "" && monthly) return null;
			// With "hs" an 8 is eight in the morning.
			const at = hours.map((hour) => `a las ${m[3] ? hour.replace(/^\d(?!\d)/, "0$&") : hour}`);
			return `${m[1]} ${at.join(" y ")}`;
		}
	);
	// "lunes 8hs", "15:30 hs", "8hs y 20hs todos los días", without "a las". "Dormir 8 hs"
	// and "un curso de 40 hs" are not times, nor "vuelo 22:30hs" when it says "a las 19".
	const hs = "\\d{1,2}(?:[:.]\\d{2})?\\s?(?:hs?|hrs?)\\b";
	const clockSaid = new RegExp(
		`(?<!\\dhs?(?:,| y) )${CLOCK_SAID.source}{1,2}(?:[:.]\\d{2})?(?![:.]?\\d|(?:(?:,| y)? \\d{1,2}(?:[:.]\\d{2})?)+\\s?hs?\\b)`
	).test(plain(text));
	cutAll(
		`(?:(?<=(?:\\b(?:hoy|manana|noche|tarde|dias?|semana|${WEEKDAY}s?|${MONTH})|\\d|\\d y),? )(?=[6-9]|1[0-2]|24)|(?=${hs}(?:,| y)? ${hs})|(?<!\\b(?:cada|en|de|a|por|durante|unas|las|ayuno|reposo|every|in|for) )(?=1[3-9]|2[0-3]|\\d+[:.]))(\\d{1,2})(?:[:.](\\d{2}))?\\s?(?:hs?|hrs?)(?!\\s+de\\s+(?!la))`,
		(m) => {
			if (clockSaid) return null;
			if (m[1] === "24") return write(m, "a medianoche");
			// Nor is "hoy 10hs" ten at night.
			const part = /\b(?:la manana|tarde|noche)\b/.test(plain(text));
			const half = /^1[01]$/.test(m[1]) && !part ? " am" : "";
			return write(m, `a las ${m[1].padStart(2, "0")}:${m[2] ?? "00"}${half}`);
		}
	);
	// "cena viernes 20.30". "Pagar mañana 20.50 a Pedro" and "mañana 2.50 m de tela" are no hour.
	cut(`(?<=\\b(?:hoy|manana|noche|tarde|${WEEKDAY}s?),? )(\\d{1,2})\\.([0-5]\\d)`, (m) =>
		PAID.test(plain(text)) || isCount(m, +m[1]) ? null : `a las ${m[1]}:${m[2]}`
	);
	// "todos los días lunes", "el día lunes".
	cut(
		`(todos los|los|cada|el)\\s+dias?(?=\\s+(?:${WEEKDAY})s?\\b(?!\\s+a\\s+(?:${WEEKDAY})))`,
		(m) => m[1]
	);
	cut(`(el|dia)\\s+primero(?=\\s+del?\\s+(?:${MONTH}|cada|todos|proximo|mes))`, (m) => `${m[1]} 1`);
	const repeat = cutRepeat(cut);
	const series = repeat !== null && repeat[0] !== "minutes";
	cutAll(
		"((?:a|para) las?)\\s+(\\d{1,2})\\s+(y|menos)\\s+(media|cuarto|cinco|diez|quince|veinte|veinticinco|\\d{1,2})(?!\\s+(?:a las?|at)\\s)",
		(m) => {
			const [hour, more] = [Number(m[2]), minutes(m[4])];
			// "todos los días a las 8 y 20" is twice a day. "A las 3 y 15" is a quarter past.
			const twice = more % 5 > 0 || (more === hour + 12 && more !== 15);
			if (series && m[3] === "y" && more <= 24 && twice) return `${m[1]} ${hour} y a las ${more}`;
			const at = hour * 60 + more * (m[3] === "y" ? 1 : -1);
			return `${m[1]} ${Math.floor(at / 60)}:${String(at % 60).padStart(2, "0")}`;
		}
	);
	if (repeat) {
		// Nothing ends a series: "hasta el viernes" stays as it is, not as the day it
		// starts on.
		text = text.replace(
			/\b(?:hasta|until|menos|excepto|except)\s+(?:(?:el|los|on)\s+)?\S+/i,
			(words) => words.replace(/\s+/g, GLUE)
		);
		cut("(?:desde|a partir de)(?=\\s+las?\\s+\\d)", () => "a");
		cut(
			`(?:desde|a partir del?|from|starting)(?=\\s+(?:(?:el|on|at)\\s+)?(?:\\d|hoy|manana|today|tomorrow|${WEEKDAY}))`
		);
	}
	// Several times a day: "a las 8, a las 14 y a las 20", "8 am y 8 pm", "a la mañana y
	// a la noche". Out of the text whole, before each piece is read on its own.
	const during = `(?:(?:por|en|a) la|in the|at)\\s+(?:${PART})`;
	const time = `(?:${during}\\s+)?(?:(?:a|para) las?|at)\\s+${clock}(?:\\s*(?:${HALF})|\\s+${during})?|${clock}\\s*(?:${HALF})|(?:2[0-4]|[01]?\\d):[0-5]\\d|al? medio\\s?dia|at noon|a (?:la )?medianoche|at midnight|${during}|(?:${PART})(?=(?:,| y| and) (?:${PART})\\b)`;
	const short = `(?:las?\\s+)?${clock}(?:\\s*(?:${HALF}))?|(?:(?:todas )?las?\\s+|cada\\s+|every\\s+)?(?:${PART})s?|noon|midnight`;
	const list =
		series &&
		cut(
			`((?:${time})(?:(?:,|,? y|,? and|(?<=[\\d.m])(?=\\s+(?:(?:a las?|at)\\s+)?\\d))\\s+(?:${time})|,? (?:y|and)\\s+(?:${short})(?!\\s+(?:a las?|at)\\s)|,\\s+(?:${short})(?=,| y | and ))+)`
		);
	if (repeat && repeat[0] !== "week") {
		cut(`los\\s+(${WEEKDAY})s?`, (m) => `el ${m[1]}`);
		// "cada 15 días el viernes" is every other Friday: 15 days later it is a Saturday.
		if (repeat.join() === "days,15" && new RegExp(`\\b(?:${WEEKDAY})\\b`).test(plain(text)))
			repeat[1] = "14";
	}
	const monthOf = (name: string) => MONTHS.findIndex((names) => names.includes(name));

	// "la reunión del lunes, mañana a las 9", "la plaza 14 de septiembre el lunes": with
	// another day, this one is part of the name. It goes back to it at the end.
	const names: string[] = [];
	const keep = (match: RegExpExecArray) =>
		String.fromCharCode(
			0xe000 + names.push(text.slice(match.index, match.index + match[0].length).trim()) - 1
		);
	const DATE = `(?:${NUMBER}\\s+(?:de\\s+)?(?:${MONTH})|(?<!\\d\\s+(?:de\\s+)?)(?:${MONTH})\\s+${NUMBER})(?!,?\\s+(?:${WEEKDAY})\\b)`;
	const DAY = `(?:hoy|today|tomorrow|(?<!\\bla )manana|${WEEKDAY}|${DATE})`;
	for (const named of [
		`(?<!\\b(?:antes|hoy|${WEEKDAY}) )(?:del?|of|from|the(?=\\s+(?:${WEEKDAY}|${MONTH})))(?:\\s+el)?\\s+${DAY}(?!\\s+(?:al?|to)\\s)`,
		`(?<!\\b(?:el|on|the|dia|para|hoy|manana|${WEEKDAY}),? )${DATE}`,
		`(?:para|for)(?:\\s+(?:el|the))?\\s+${DAY}`
	]) {
		const rest = plain(text).replace(new RegExp(`(?:^|\\s)(?:${named})(?=$|[\\s,.;])`, "g"), " ");
		if (
			new RegExp(`(?:^|\\s)(?:${DAY}|tonight|(?:esta|this) (?:${PART}))(?=$|[\\s,.;])`).test(rest)
		)
			cutAll(named, keep);
	}

	// "misa domingo 11": then it is the hour, if there is no other. "Sábado 9 y media" always is.
	if (!list && !new RegExp(`${CLOCK_SAID.source}|\\d:\\d|\\d\\s?(?:${HALF})`).test(plain(text)))
		cut(
			`(${WEEKDAY})\\s+(2[0-3]|1?\\d)(?:\\s+y\\s+(media|cuarto|30|45))?(?!\\s+(?:del?|al?|to|y|and|o|or|h|hs|horas)\\b)`,
			(m) =>
				(m[3] || isOff(m[1], +m[2])) && !isCount(m, +m[2])
					? `${m[1]} a las ${m[2]}:${m[3] ? minutes(m[3]) : "00"}`
					: null
		);

	let day: number | null = null;
	let ofAnyMonth = false;
	// "la factura del 30/11 mañana": with a day of its own, a bare date is part of the name.
	const bare = new RegExp(`\\b(?:hoy|today|tomorrow|(?<!la )manana|${WEEKDAY})\\b`).test(
		plain(text)
	)
		? "(?!)"
		: getLocale() === "en"
			? `(?:${SURE_DATE}|${SURE_US_DATE})`
			: SURE_DATE;
	// "la avenida 6 de agosto" is a place.
	let found = cut(
		`(?<!\\b(?:at|la|en|avenida|av\\.?|calle|plaza) )${ON}*${NUMBER}\\s+(?:de\\s+|of\\s+)?(${MONTH})${YEAR}`
	);
	if (found) {
		day = nextDate(today, +found[1], monthOf(found[2]), found[3] ? +found[3] : undefined);
	} else if ((found = cut(`${ON}*(${MONTH})\\s+(?:the\\s+)?${NUMBER}${YEAR}`))) {
		day = nextDate(today, +found[2], monthOf(found[1]), found[3] ? +found[3] : undefined);
	} else if (
		(found = cut(`(?:(${ON}*(?:el|on|dia|${WEEKDAY}),?\\s+)|${bare})${SLASH}`, (m) => {
			if (m[1] || m[4]) return "";
			const before = plain(text).slice(0, m.index);
			return PRESSURE.test(before) || (+m[2] <= +m[3] && COUNTED.test(before)) ? null : "";
		}))
	) {
		day = slashed(found);
	} else if (
		(found = cut(
			`(?:${ON}*${NUMBER}\\s+(?:del?|of)\\s+|(?<!\\b(?:del?|of) ))(?:(?:el\\s+)?(?:proximo mes|mes (?:que viene|proximo))|next month)`
		))
	) {
		day = addMonths(today, 1, found[1] ? +found[1] : undefined);
	} else if (
		(found = cut(
			`(?:para\\s+)?(?:el|on the|${WEEKDAY})\\s+(?:(?:dia|${WEEKDAY})\\s+)?${NUMBER}(?!\\s+(?:de|[ap]\\.?\\s?m|h|hs|horas)\\b)`,
			(m) => {
				const weekday = weekdayIn(m);
				const near = nextDate(today, +m[1]) < addDays(today, 7);
				return weekday && (near || isOff(weekday, +m[1])) && isCount(m, +m[1]) ? null : "";
			}
		))
	) {
		// "cena viernes 17 a las 21", if the 17th is a Sunday: better to ask.
		day = isOff(weekdayIn(found), +found[1]) ? NaN : nextDate(today, +found[1]);
		ofAnyMonth = true;
	} else if (
		(found = cut(
			"(?:en|dentro de|in|within)\\s+(\\d{1,3})\\s+(?:(dias habiles|dias laborables|business days|working days)|(dias?|days?)|(semanas?|weeks?)|(?:mes|meses|months?))"
		))
	) {
		const count = +found[1];
		if (found[2]) {
			day = today;
			for (let left = count; left > 0; left -= new Date(day).getDay() % 6 ? 1 : 0)
				day = addDays(day, 1);
		} else if (found[3] || found[4]) day = addDays(today, count * (found[4] ? 7 : 1));
		else day = addMonths(today, count);
	} else if (
		// "el informe de la próxima semana" is a name, "el martes de la próxima semana" is not.
		cut(
			`(?<!(?<!\\b(?:${WEEKDAY}) )\\b(?:de|of)(?: la)? )(?:(?:la\\s+)?(?:proxima semana|semana (?:que viene|proxima))|next week)`
		)
	) {
		const named = cut(`(?:(?:el|este|on|this)\\s+)*(${WEEKDAY})(?:\\s+(?:de|of))?`);
		const monday = (8 - now.getDay()) % 7 || 7;
		day = addDays(today, monday + (named ? (weekdayOf(named[1]) + 6) % 7 : 0));
	}

	const part =
		cut(`(esta|this)\\s+(${PART})`) ??
		cut("(to)(night)") ??
		cut(`()(?:por la|en la|a la|in the|at)\\s+(${PART})(?!\\s+de\\b)`) ??
		cut(
			`()(?<=\\b(?:hoy|(?<!\\bla )manana|tomorrow|${WEEKDAY})\\s)(?:de\\s+)?(${PART})(?!\\s+de\\b)`
		);
	const hour = part && PARTS[part[2] as keyof typeof PARTS];
	const noon = cut("al? medio\\s?dia|at noon");
	const midnight =
		cut("(?:(?:a|para) las )?12(?:[:.](\\d{2}))? de la noche|a (?:la )?medianoche|at midnight") ??
		(hour === 21 ? cut("(?:(?:a|para) las|at) 12(?:[:.](\\d{2}))?(?:\\s?a\\.?\\s?m\\.?)?") : null);

	// "el sábado a las 8 por la noche" said on a Saturday: is it gone? The half says it.
	if (hour && !midnight)
		cut(
			"((?:(?:a|para) las?|at)\\s+\\d{1,2}(?:[:.]\\d{2})?)(?!\\s*(?:[ap]\\.?\\s?m|de la|del|in the))",
			(m) => `${m[1]} ${HALVES[hour]}`
		);

	// "hoy sábado" is just today.
	cut(`(hoy|today),?\\s+(?:${WEEKDAY})`, (m) => m[1]);
	const ownDay = SAYS_DAY.test(plain(text));
	const onToday =
		(!ownDay && cut("hoy|today") && day === null) || day === today || Boolean(part?.[1]);
	// "los lunes" says its days too.
	const ownDays = repeat?.[0] === "week" && repeat[1].length % 7 > 0;
	if (day === null && !ownDay && !onToday && !ownDays) day = picked;
	const later = day !== null && day > today;
	const start = later ? day! : today;
	// Seen from 6:59, "a las 7" is that morning and "a las 6" is in the afternoon.
	const dawn = new Date(atHour(start, 6, 59));
	let times: Date[] = [];
	if (list) {
		// With "a las 18" among them, "a las 6" is six in the morning.
		const in24h = /(?:^|[^\d:.])(?:0|1[3-9]|2\d)/.test(list[1]);
		// Each one is the next to come after the last.
		const timesFrom = (last: Date) =>
			[...list[1].matchAll(new RegExp(`${time}|${short}`, "g"))].map(([said]) => {
				const part = PARTS[new RegExp(PART).exec(said)?.[0] as keyof typeof PARTS];
				let [, h, m = "00"] = /(\d+)(?:[:.](\d+))?/.exec(said) ?? [];
				let half = new RegExp(HALF).exec(said)?.[0] ?? HALVES[part] ?? "";
				// "a las 8, a las 4 y a las 12" ends at midnight.
				const ends =
					h === "12" && (/noche/.test(half) || (!half && !in24h && last.getHours() > 11));
				if (ends || h === "24" || /medianoche|midnight/.test(said)) [h, half] = ["00", ""];
				h ??= /medio|noon/.test(said) ? "12" : String(part);
				last = parseWhen(`a las ${in24h ? h.padStart(2, "0") : h}:${m} ${half}`, last)!.at;
				return last;
			});
		times = timesFrom(dawn);
		// "a las 6, a las 2 y a las 10" goes past midnight: it starts in the morning.
		if (startOfDay(times[times.length - 1]) > start) times = timesFrom(new Date(start));
	}
	const read = parseWhen(text, later || series ? dawn : midnight ? new Date(today) : now);
	// For another day only the hour is read: "a las 5 am", already gone at 6:59,
	// would be of the next one.
	let at =
		later || (series && (!ownDay || !read))
			? atHour(start, read?.at.getHours() ?? 9, read?.at.getMinutes())
			: (read?.at.getTime() ?? null);
	if (list) at = atHour(at ?? today, times[0].getHours(), times[0].getMinutes());
	else if (noon) at = atHour(at ?? today, 12);
	else if (midnight) {
		// It closes the day that is said; with none, it is the next one to come.
		at = atHour(at ?? today, at === null ? 0 : 24, Number(midnight[1] ?? 0));
	} else if (hour && at !== null) {
		const said = new Date(at).getHours();
		// Nine is also what a day without an hour gets: fine in the morning and at
		// night, and nobody means nine in the afternoon.
		if (said === 9 && (hour === 15 || hour === 4)) at = atHour(at, hour);
		else if (hour < 12 ? said >= 12 : said < 12 && !(hour === 21 && said < 6))
			at += (hour < 12 ? -12 : 12) * 3_600_000;
	} else if (hour || (onToday && at === null)) at = atHour(today, hour || 9);

	if (at !== null && !series) {
		if (at <= now.getTime()) at = addDays(at, 1);
		// "cada 8 horas desde las 8 am" said at eleven goes on at four.
		if (repeat && !ownDay && !later && !midnight && startOfDay(at) > today)
			at = nextTime({ at: addDays(at, -1), every: `minutes ${repeat[1]}` }, now.getTime());
		// "hoy a las 14" said at three still means today: there is no time left. "Esta
		// noche a la 1" is tonight.
		else if (onToday && !midnight && startOfDay(at) !== today) {
			const late = new Date(at).getHours() < 6 && /de la (?:noche|madrugada)/.test(plain(text));
			if (!late) at = null;
		}
	}
	// Nor in a date that is over or never comes.
	if (day !== null && !(day >= today)) at = null;

	let every: string | undefined;
	if (repeat && !series) {
		every = `minutes ${repeat[1]}`;
		at ??= now.getTime() + Number(repeat[1]) * 60_000;
	} else if (repeat && at !== null) {
		const first = new Date(at);
		const clocks = (list ? times : [first])
			.map((time) => time.getHours() * 60 + time.getMinutes())
			.sort((a, b) => a - b)
			.map((time) => `${Math.floor(time / 60)}:${String(time % 60).padStart(2, "0")}`);
		const [unit, of] = repeat;
		const days =
			unit === "months"
				? `${of} ${first.getDate()}`
				: unit === "week" && midnight
					? of.replace(/\d/g, (name) => String((Number(name) + 1) % 7))
					: of;
		every = `${unit} ${days || first.getDay()} ${[...new Set(clocks)].join(",")}`;
		// "el 31 de cada mes" said in November starts on the 30th.
		// "El 29 de febrero de cada año" is the 28th in a year without one.
		const leap = repeat.join() === "months,12" && first.getMonth() === 1 && first.getDate() === 29;
		const from =
			repeat.join() === "months,1" && ofAnyMonth
				? today
				: startOfDay(leap ? addMonths(at, -48) : first);
		at = nextTime({ at: from, every }, now.getTime(), Math.max(from - 1, now.getTime()));
	}

	const name = (read ? read.text : text)
		.replace(/[\ue000-\uf8ff]/g, (name) => names[name.charCodeAt(0) - 0xe000] ?? name)
		.replace(/[\s\u2060]+/g, " ")
		.replace(/ (?=[,;])/g, "");
	const label = typed
		.reduce((name, [ours, theirs]) => name.replace(ours, () => theirs), name)
		.replace(/^[\s,.;:]+|[\s,.;:]+$/g, "")
		.replace(/^(?:que|to|that)\s+/i, "")
		// "para mañana", "antes del viernes"
		.replace(/(^|\s)(?:para|antes del?|before|by|for)$/i, (word) =>
			read || text !== request ? "" : word
		);
	return {
		text: label.charAt(0).toLocaleUpperCase() + label.slice(1),
		at,
		...(every && { every }),
		said: saidRanges(input, label)
	};
}

export type Soon =
	| "inAnHour"
	| "thisAfternoon"
	| "tonight"
	| "tomorrow"
	| "morning"
	| "afternoon"
	| "evening";

/** Times to choose from when the text says none, soonest first. */
export function suggestTimes(now: Date, picked: number | null): { when: Soon; at: number }[] {
	const today = startOfDay(now);
	if (picked !== null && picked > today) {
		return [
			{ when: "morning", at: atHour(picked, 9) },
			{ when: "afternoon", at: atHour(picked, 15) },
			{ when: "evening", at: atHour(picked, 21) }
		];
	}
	const soon = now.getTime() + 3_600_000;
	const rest = [
		{ when: "thisAfternoon" as const, at: atHour(today, 15) },
		{ when: "tonight" as const, at: atHour(today, 21) }
	].find(({ at }) => at > soon);
	return [
		{ when: "inAnHour", at: soon },
		...(rest ? [rest] : []),
		{ when: "tomorrow", at: atHour(addDays(today, 1), 9) }
	];
}
