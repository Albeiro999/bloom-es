export const MAX_CLOCKS = 3;

export const CALENDARS = [
	"chinese",
	"islamic-civil",
	"hebrew",
	"persian",
	"indian",
	"buddhist"
] as const;
export type SecondCalendar = (typeof CALENDARS)[number];

export const isSecondCalendar = (value: unknown): value is SecondCalendar =>
	(CALENDARS as readonly unknown[]).includes(value);

// The ES2020 lib does not know supportedValuesOf.
export function timeZones(): string[] {
	const intl = Intl as unknown as { supportedValuesOf?: (key: "timeZone") => string[] };
	return intl.supportedValuesOf?.("timeZone") ?? [];
}

// Building an Intl.DateTimeFormat is slow.
const formats = new Map<string, Intl.DateTimeFormat>();

function formatter(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
	const key = `${locale}|${JSON.stringify(options)}`;
	let format = formats.get(key);
	if (!format) {
		format = new Intl.DateTimeFormat(locale, options);
		formats.set(key, format);
	}
	return format;
}

export function isTimeZone(value: unknown): value is string {
	if (typeof value !== "string" || !value) return false;
	try {
		formatter("en-US", { timeZone: value });
		return true;
	} catch {
		return false;
	}
}

export function parseClocks(value: string | null): string[] {
	try {
		const list: unknown = JSON.parse(value ?? "[]");
		return Array.isArray(list) ? [...new Set(list.filter(isTimeZone))].slice(0, MAX_CLOCKS) : [];
	} catch {
		return [];
	}
}

// Browsers still list some cities by the name they had.
const RENAMED: Record<string, string> = {
	Asmera: "Asmara",
	Calcutta: "Kolkata",
	Enderbury: "Kanton",
	Faeroe: "Faroe",
	Godthab: "Nuuk",
	Katmandu: "Kathmandu",
	Kiev: "Kyiv",
	Ponape: "Pohnpei",
	Rangoon: "Yangon",
	Saigon: "Ho Chi Minh",
	Truk: "Chuuk"
};

export function cityName(zone: string): string {
	const city = zone.slice(zone.lastIndexOf("/") + 1).replace(/_/g, " ");
	return RENAMED[city] ?? city;
}

export function zoneOffset(zone: string, at: Date): number {
	const parts = formatter("en-US", {
		timeZone: zone,
		hourCycle: "h23",
		year: "numeric",
		month: "numeric",
		day: "numeric",
		hour: "numeric",
		minute: "numeric",
		second: "numeric"
	}).formatToParts(at);
	const get = (type: Intl.DateTimeFormatPartTypes) =>
		Number(parts.find((part) => part.type === type)?.value);
	const wall = Date.UTC(
		get("year"),
		get("month") - 1,
		get("day"),
		get("hour"),
		get("minute"),
		get("second")
	);
	// "|| 0": rounding the milliseconds off can give -0.
	return Math.round((wall - at.getTime()) / 60_000) || 0;
}

export function clockAt(
	zone: string,
	at: Date,
	{ locale, hour24, home }: { locale: string; hour24: boolean; home?: string }
): { time: string; diffMinutes: number; dayShift: -1 | 0 | 1 } {
	const there = zoneOffset(zone, at);
	const here = zoneOffset(home ?? Intl.DateTimeFormat().resolvedOptions().timeZone, at);
	const day = (offset: number) => Math.floor((at.getTime() + offset * 60_000) / 86_400_000);
	return {
		time: formatter(locale, {
			timeZone: zone,
			hour: "numeric",
			minute: "2-digit",
			hourCycle: hour24 ? "h23" : "h12"
		}).format(at),
		diffMinutes: there - here,
		dayShift: Math.sign(day(there) - day(here)) as -1 | 0 | 1
	};
}

/** Empty for no difference. */
export function offsetLabel(diffMinutes: number, locale: string): string {
	if (!diffMinutes) return "";
	const total = Math.abs(diffMinutes);
	const hours = new Intl.NumberFormat(locale).format(Math.floor(total / 60));
	const minutes = total % 60;
	const rest = minutes
		? `:${new Intl.NumberFormat(locale, { minimumIntegerDigits: 2 }).format(minutes)}`
		: "";
	return `${diffMinutes > 0 ? "+" : "−"}${hours}${rest} h`;
}

const plain = (text: string) =>
	text
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/_/g, " ")
		.toLowerCase()
		.trim();

// What a zone can be found by, in the language in use: "Asia/Tokyo Tokyo hora de Japón".
const searchable = new Map<string, Map<string, string>>();

function zoneTexts(locale: string): Map<string, string> {
	let texts = searchable.get(locale);
	if (!texts) {
		// The ES2020 lib does not know this style.
		const timeZoneName = "shortGeneric" as "short";
		const now = new Date();
		texts = new Map(
			timeZones().map((timeZone) => {
				const local = new Intl.DateTimeFormat(locale, { timeZone, timeZoneName })
					.formatToParts(now)
					.find((part) => part.type === "timeZoneName")?.value;
				return [timeZone, plain(`${timeZone} ${cityName(timeZone)} ${local ?? ""}`)];
			})
		);
		searchable.set(locale, texts);
	}
	return texts;
}

/** By city, or by the country or city in the language of `locale`. */
export function searchZones(query: string, locale: string, limit = 8): string[] {
	const wanted = plain(query);
	if (!wanted) return [];
	const first: string[] = [];
	const rest: string[] = [];
	for (const [zone, text] of zoneTexts(locale)) {
		if (plain(cityName(zone)).startsWith(wanted)) first.push(zone);
		else if (text.includes(wanted)) rest.push(zone);
	}
	return [...first, ...rest].slice(0, limit);
}

const inCalendar = (locale: string, calendar: SecondCalendar) =>
	new Intl.Locale(locale, { calendar }).toString();

export function secondDate(date: Date, calendar: SecondCalendar, locale: string): string {
	return formatter(inCalendar(locale, calendar), {
		day: "numeric",
		month: "long",
		year: "numeric"
	}).format(date);
}

export function secondDay(date: Date, calendar: SecondCalendar, locale: string): string {
	const format = formatter(inCalendar(locale, calendar), { day: "numeric" });
	return format.formatToParts(date).find((part) => part.type === "day")?.value ?? "";
}
