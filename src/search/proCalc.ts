// Direct answers beyond sums: the hour somewhere else, dates, colors, bases,
// epoch, UUIDs, passwords, Base64 and SHA-256. Every one asks for its own words,
// so the name of a program or a file is never taken for one. Nothing leaves the PC.
import { plain } from "./math";

export interface ProAnswer {
	kind: "zone" | "date" | "color" | "base" | "epoch" | "uuid" | "password" | "base64" | "sha256";
	title: string;
	/** What was asked, or more about the answer. Null: the caller says it with words. */
	subtitle: string | null;
	copy: string;
	/** Other ways to write it, to copy them too. */
	also?: string[];
	/** A color to show beside it. */
	swatch?: string;
}

export interface ProContext {
	now: number;
	locale: string;
	hour12: boolean;
	/** The SHA-256 of a text, once it is known: Web Crypto answers later. */
	digest?: { text: string; hex: string };
}

const DAY_MS = 86_400_000;

// ── Hours somewhere else ────────────────────────────────────────────────────

/** Places people ask for by a name that is not the one of their time zone, or
 * that is another in Spanish. Without accents. */
const PLACES: Record<string, string> = Object.create(null);
for (const [zone, names] of Object.entries({
	"America/New_York":
		"nueva york|new york|nyc|washington|boston|miami|atlanta|filadelfia|philadelphia|orlando",
	"America/Chicago": "houston|dallas|austin|nueva orleans|new orleans",
	"America/Los_Angeles":
		"los angeles|san francisco|seattle|las vegas|san diego|california|silicon valley",
	"America/Toronto": "ottawa|montreal",
	"America/Mexico_City": "mexico|ciudad de mexico|cdmx|mexico city|guadalajara",
	"America/Bogota": "colombia|medellin|cali",
	"America/Lima": "peru|cusco|cuzco|arequipa",
	"America/La_Paz": "bolivia|santa cruz de la sierra|cochabamba|sucre|el alto|tarija",
	"America/Santiago": "chile|santiago de chile|valparaiso",
	"America/Argentina/Buenos_Aires": "argentina|buenos aires|cordoba argentina|rosario|mendoza",
	"America/Sao_Paulo": "san pablo|sao paulo|rio de janeiro|brasilia|brasil|brazil",
	"America/Asuncion": "paraguay",
	"America/Montevideo": "uruguay",
	"America/Caracas": "venezuela",
	"America/Guayaquil": "ecuador|quito",
	"America/Havana": "cuba|la habana",
	"America/Panama": "panama",
	"America/Costa_Rica": "costa rica",
	"America/Santo_Domingo": "republica dominicana|dominican republic",
	"Europe/London": "londres|inglaterra|england|reino unido|uk|united kingdom|edimburgo|edinburgh",
	"Europe/Madrid": "espana|spain|barcelona|valencia|sevilla|seville",
	"Europe/Paris": "francia|france|lyon|marsella",
	"Europe/Berlin": "alemania|germany|munich|frankfurt|hamburgo|hamburg",
	"Europe/Rome": "roma|italia|italy|milan|napoles|venecia|venice",
	"Europe/Lisbon": "lisboa|portugal|oporto|porto",
	"Europe/Brussels": "bruselas|belgica|belgium",
	"Europe/Amsterdam": "holanda|paises bajos|netherlands",
	"Europe/Zurich": "suiza|switzerland|ginebra|geneva",
	"Europe/Vienna": "viena|austria",
	"Europe/Athens": "atenas|grecia|greece",
	"Europe/Moscow": "moscu|rusia|russia",
	"Europe/Kyiv": "kiev|kyiv|ucrania|ukraine",
	"Europe/Istanbul": "estambul|turquia|turkey|ankara",
	"Europe/Warsaw": "varsovia|polonia|poland",
	"Europe/Prague": "praga",
	"Europe/Copenhagen": "copenhague|dinamarca|denmark",
	"Europe/Stockholm": "estocolmo|suecia|sweden",
	"Europe/Dublin": "irlanda|ireland",
	"Asia/Tokyo": "tokio|japon|japan|osaka|kioto|kyoto",
	"Asia/Seoul": "seul|corea|corea del sur|korea|south korea",
	"Asia/Shanghai": "china|pekin|beijing|shenzhen",
	"Asia/Hong_Kong": "hong kong",
	"Asia/Singapore": "singapur",
	"Asia/Kolkata": "india|nueva delhi|new delhi|delhi|bombay|mumbai|bangalore|calcuta",
	"Asia/Dubai": "emiratos arabes|abu dhabi|emirates",
	"Asia/Jerusalem": "israel|tel aviv",
	"Asia/Manila": "filipinas|philippines",
	"Asia/Bangkok": "tailandia|thailand",
	"Asia/Ho_Chi_Minh": "vietnam|hanoi",
	"Africa/Cairo": "el cairo|egipto|egypt",
	"Africa/Johannesburg": "sudafrica|south africa|johannesburgo",
	"Australia/Sydney": "sidney|canberra",
	"Pacific/Auckland": "nueva zelanda|new zealand",
	"Pacific/Honolulu": "hawai|hawaii",
	UTC: "utc|gmt"
})) {
	for (const name of names.split("|")) PLACES[name] = zone;
}

let zones: Record<string, string> | null = null;

function zoneOf(place: string): string | undefined {
	if (!zones) {
		zones = Object.create(null) as Record<string, string>;
		// Not in the types of ES2020; WebView2 has it.
		const { supportedValuesOf } = Intl as { supportedValuesOf?: (key: string) => string[] };
		// "America/La_Paz" → "la paz".
		for (const zone of supportedValuesOf?.("timeZone") ?? [])
			zones[plain(zone.slice(zone.lastIndexOf("/") + 1)).replace(/_/g, " ")] = zone;
	}
	return PLACES[place] ?? zones[place];
}

const HOUR_IN =
	/^(?:(?:que )?hora (?:es )?(?:en|de)|(?:what )?time (?:is it )?(?:in|at)) (?:el |la |the )?(.+?)\??$/;

function zoneAnswer(
	written: string,
	text: string,
	{ now, locale, hour12 }: ProContext
): ProAnswer | null {
	const place = HOUR_IN.exec(text)?.[1];
	if (!place) return null;
	// "La Paz" and "El Cairo" are named with their article.
	const zone = zoneOf(place) ?? zoneOf(/(?:el|la) .+$/.exec(text)?.[0].replace(/\?$/, "") ?? "");
	if (!zone) return null;
	const show = (options: Intl.DateTimeFormatOptions) =>
		new Intl.DateTimeFormat(locale, { timeZone: zone, ...options }).format(now);
	const title = show({ hour: "numeric", minute: "2-digit", hour12 });
	const day = show({ weekday: "long", day: "numeric", month: "long" });
	// As it was written: the zone may be of another city, and is named in English.
	const at = text.lastIndexOf(place);
	const typed = written.slice(at, at + place.length);
	const name = typed.charAt(0).toUpperCase() + typed.slice(1);
	const offset = new Intl.DateTimeFormat("en", {
		timeZone: zone,
		timeZoneName: "shortOffset"
	} as Intl.DateTimeFormatOptions)
		.formatToParts(now)
		.find(({ type }) => type === "timeZoneName")?.value;
	const subtitle = [name, day, zone === "UTC" ? "" : offset].filter(Boolean).join(" · ");
	return { kind: "zone", title, subtitle, copy: title };
}

// ── Dates ───────────────────────────────────────────────────────────────────

/** Noon, so that a change of the clocks never moves the day. */
function noon(year: number, month: number, day: number): Date | null {
	const date = new Date(year, month - 1, day, 12);
	return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
		? date
		: null;
}

function readDate(text: string, now: number, locale: string): Date | null {
	const today = new Date(now);
	today.setHours(12, 0, 0, 0);
	const near = { hoy: 0, today: 0, manana: 1, tomorrow: 1, ayer: -1, yesterday: -1 }[text];
	if (near !== undefined) {
		today.setDate(today.getDate() + near);
		return today;
	}
	const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
	if (iso) return noon(+iso[1], +iso[2], +iso[3]);
	const own = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text);
	if (!own) return null;
	// The month goes first only where people write it so.
	const [first] = new Intl.DateTimeFormat(locale)
		.formatToParts(now)
		.filter(({ type }) => type === "day" || type === "month");
	return first.type === "month" ? noon(+own[3], +own[1], +own[2]) : noon(+own[3], +own[2], +own[1]);
}

const STEP =
	/^(\S+) ?([+-]) ?(\d{1,5}) ?(d|dias?|days?|semanas?|weeks?|mes|meses|months?|anos?|years?)$/;
const BETWEEN =
	/^(?:(?:cuantos )?dias (?:que )?(?:faltan )?(hasta|para|desde)(?: el)?|(?:how many )?days (until|till|to|since)) (\S+)\??$/;

function dateAnswer(text: string, { now, locale }: ProContext): ProAnswer | null {
	const long = (date: Date) =>
		date.toLocaleDateString(locale, {
			weekday: "long",
			day: "numeric",
			month: "long",
			year: "numeric"
		});
	const step = STEP.exec(text);
	if (step) {
		const date = readDate(step[1], now, locale);
		if (!date) return null;
		const count = Number(step[3]) * (step[2] === "-" ? -1 : 1);
		const unit = step[4];
		if (unit.startsWith("d")) date.setDate(date.getDate() + count);
		else if (/^[sw]/.test(unit)) date.setDate(date.getDate() + count * 7);
		else {
			const day = date.getDate();
			date.setDate(1);
			date.setMonth(date.getMonth() + count * (unit.startsWith("m") ? 1 : 12));
			// January 31 and a month is the last of February, not March 3.
			const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
			date.setDate(Math.min(day, last));
		}
		const pad = (value: number, size = 2) => String(value).padStart(size, "0");
		const iso = `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
		return { kind: "date", title: long(date), subtitle: null, copy: long(date), also: [iso] };
	}
	const between = BETWEEN.exec(text);
	const date = between && readDate(between[3], now, locale);
	if (!date) return null;
	const since = /desde|since/.test(between[1] ?? between[2]);
	const days =
		Math.round((date.getTime() - new Date(now).setHours(12, 0, 0, 0)) / DAY_MS) * (since ? -1 : 1);
	const title = new Intl.NumberFormat(locale, {
		style: "unit",
		unit: "day",
		unitDisplay: "long"
	}).format(days);
	return { kind: "date", title, subtitle: long(date), copy: String(days) };
}

// ── Colors ──────────────────────────────────────────────────────────────────

/** Red, green and blue from 0 to 1. */
type Rgb = [number, number, number];

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const inside = (c: number) => Math.min(1, Math.max(0, c));

function hslToRgb(h: number, s: number, l: number): Rgb {
	const at = (n: number) => {
		const k = (n + h / 30) % 12;
		return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
	};
	return [at(0), at(8), at(4)];
}

// The matrices of OKLab (Björn Ottosson), as CSS uses them.
function oklchToRgb(l: number, c: number, h: number): Rgb {
	const [a, b] = [c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
	const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
	return [
		4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
		-1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
		-0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S
	].map((v) => inside(fromLinear(v))) as Rgb;
}

const trim = (value: number, digits: number) => String(Number(value.toFixed(digits)));

function colorTexts([r, g, b]: Rgb) {
	const bytes = [r, g, b].map((c) => Math.round(c * 255));
	const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
	const d = max - min;
	const l = (max + min) / 2;
	const s = d && d / (1 - Math.abs(2 * l - 1));
	const turn = !d ? 0 : max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4;

	const [R, G, B] = [r, g, b].map(toLinear);
	const L = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
	const M = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
	const S = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
	const okL = 0.2104542553 * L + 0.793617785 * M - 0.0040720468 * S;
	const okA = 1.9779984951 * L - 2.428592205 * M + 0.4505937099 * S;
	const okB = 0.0259040371 * L + 0.7827717662 * M - 0.808675766 * S;
	const chroma = Math.hypot(okA, okB);
	// A gray has no hue: what is left there is noise.
	const okH = chroma < 0.0005 ? 0 : ((Math.atan2(okB, okA) * 180) / Math.PI + 360) % 360;
	return {
		hex: `#${bytes.map((byte) => byte.toString(16).padStart(2, "0")).join("")}`,
		rgb: `rgb(${bytes.join(", ")})`,
		hsl: `hsl(${Math.round(turn * 60 + 360) % 360}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`,
		oklch: `oklch(${trim(okL * 100, 2)}% ${trim(chroma, 4)} ${trim(okH, 2)})`
	};
}

type ColorName = keyof ReturnType<typeof colorTexts>;

const COLOR =
	/^(?:#([\da-f]{3}|[\da-f]{6})|(rgb|hsl|oklch)\(([^()]+)\))(?: (?:a|en|to|in|as) (hex|rgb|hsl|oklch))?$/;

function readColor(hex: string | undefined, space: string, inner: string): Rgb | null {
	if (hex) {
		const full = hex.length === 3 ? hex.replace(/./g, "$&$&") : hex;
		return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255) as Rgb;
	}
	const parts = inner.split(/[\s,]+/).filter(Boolean);
	const read = parts.map((part) => /^(-?\d*\.?\d+)(%|deg)?$/.exec(part));
	if (read.length !== 3 || read.some((part) => !part)) return null;
	const [x, y, z] = read.map((part) => Number(part![1]));
	const percent = read.map((part) => part![2] === "%");
	const turn = (h: number) => ((h % 360) + 360) % 360;
	if (space === "rgb") return [x, y, z].map((v, i) => inside(v / (percent[i] ? 100 : 255))) as Rgb;
	if (space === "hsl") return hslToRgb(turn(x), inside(y / 100), inside(z / 100));
	return oklchToRgb(
		inside(percent[0] ? x / 100 : x),
		Math.max(0, percent[1] ? y * 0.004 : y),
		turn(z)
	);
}

function colorAnswer(text: string): ProAnswer | null {
	const found = COLOR.exec(text);
	const rgb = found && readColor(found[1], found[2], found[3]);
	if (!rgb) return null;
	const texts = colorTexts(rgb);
	const from = (found[1] ? "hex" : found[2]) as ColorName;
	const to = (found[4] as ColorName | undefined) ?? (from === "hex" ? "rgb" : "hex");
	const also = (Object.keys(texts) as ColorName[])
		.filter((name) => name !== to)
		.map((name) => texts[name]);
	return {
		kind: "color",
		title: texts[to],
		subtitle: also.filter((other) => other !== texts[from]).join(" · "),
		copy: texts[to],
		also,
		swatch: texts.hex
	};
}

// ── Bases and epoch ─────────────────────────────────────────────────────────

const BASES: Record<string, [radix: number, prefix: string]> = Object.create(null);
for (const [names, radix, prefix] of [
	["dec decimal", 10, ""],
	["hex hexadecimal", 16, "0x"],
	["bin binario binary", 2, "0b"],
	["oct octal", 8, "0o"]
] as const)
	for (const name of names.split(" ")) BASES[name] = [radix, prefix];

function baseAnswer(text: string): ProAnswer | null {
	const found =
		/^(0x[\da-f]{1,32}|0b[01]{1,128}|0o[0-7]{1,43}|\d{1,39})(?: (?:a|en|to|in|as) ([a-z]+))?$/.exec(
			text
		);
	if (!found) return null;
	const [, typed, name] = found;
	const written = /^0[xbo]/.test(typed);
	// A number alone is something to search for; 0xff alone can only be this.
	if ((!name && !written) || (name && !BASES[name])) return null;
	const [radix, prefix] = BASES[name ?? "dec"];
	const value = BigInt(typed);
	const title = prefix + value.toString(radix);
	if (title === typed) return null;
	const also = Object.values(BASES)
		.map(([other, mark]) => mark + value.toString(other))
		.filter((other, i, all) => all.indexOf(other) === i && other !== title && other !== typed);
	return { kind: "base", title, subtitle: `${typed} =`, copy: title, also };
}

function epochAnswer(text: string, context: ProContext): ProAnswer | null {
	const found = /^(?:epoch|unix|timestamp)(?: (\S+))?$/.exec(text);
	if (!found) return null;
	const { now, locale, hour12 } = context;
	const asked = found[1];
	if (asked && /^-?\d{1,14}$/.test(asked)) {
		// From eleven digits on they are milliseconds: in seconds it would be the year 5138.
		const at = Number(asked) * (asked.replace("-", "").length > 10 ? 1 : 1000);
		const title = new Date(at).toLocaleString(locale, {
			dateStyle: "medium",
			timeStyle: "medium",
			hour12
		});
		const iso = new Date(at).toISOString();
		return { kind: "epoch", title, subtitle: iso, copy: title, also: [iso] };
	}
	const date = asked ? readDate(asked, now, locale) : new Date(now);
	if (!date) return null;
	// A day starts at midnight.
	if (asked) date.setHours(0, 0, 0, 0);
	const title = String(Math.floor(date.getTime() / 1000));
	const subtitle = date.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short", hour12 });
	return { kind: "epoch", title, subtitle, copy: title };
}

// ── Made here: UUIDs, passwords, Base64 and SHA-256 ─────────────────────────

/** Without the ones that look alike: 0 O 1 l I. */
const SETS = ["abcdefghijkmnopqrstuvwxyz", "ABCDEFGHJKLMNPQRSTUVWXYZ", "23456789", "!#$%&*+-=?@_"];

/** A password with at least one of each kind, every character as likely as the next. */
export function makePassword(length: number): string {
	const all = SETS.join("");
	// Bytes past the last whole round would favor the first characters.
	const limit = 256 - (256 % all.length);
	for (;;) {
		let made = "";
		while (made.length < length) {
			for (const byte of crypto.getRandomValues(new Uint8Array(length)))
				if (byte < limit && made.length < length) made += all[byte % all.length];
		}
		if (SETS.every((set) => [...made].some((char) => set.includes(char)))) return made;
	}
}

/** What was made for the text in the field: the list is built again while it is
 * shown, and must not change under Enter. Another text forgets it. */
let made: { text: string; value: string } | null = null;
function once(text: string, make: () => string): string {
	if (made?.text !== text) made = { text, value: make() };
	return made.value;
}

const HASH = /^sha-?256\s+(\S.*)$/i;
/** The text whose SHA-256 is asked for, exactly as it was written. */
export const hashedText = (query: string) => HASH.exec(query.trim())?.[1] ?? null;

export async function sha256(text: string): Promise<string> {
	const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
	return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function base64(text: string): string {
	return btoa(String.fromCharCode(...new TextEncoder().encode(text)));
}

function madeAnswer(query: string, text: string, context: ProContext): ProAnswer | null {
	if (/^(?:uuid|guid)$/.test(text)) {
		const title = once(text, () => crypto.randomUUID());
		return { kind: "uuid", title, subtitle: null, copy: title };
	}
	const length = Number(/^(?:pass|password|contrasena|clave) (\d{1,3})$/.exec(text)?.[1]);
	if (length >= 8 && length <= 128) {
		const title = once(text, () => makePassword(length));
		return { kind: "password", title, subtitle: null, copy: title };
	}
	made = null;
	const encoded = /^(?:b64|base64)\s+(\S.*)$/i.exec(query)?.[1];
	if (encoded) {
		const title = base64(encoded);
		return { kind: "base64", title, subtitle: `${encoded} =`, copy: title };
	}
	const hashed = hashedText(query);
	if (hashed && context.digest?.text === hashed) {
		const { hex } = context.digest;
		return { kind: "sha256", title: hex, subtitle: `${hashed} =`, copy: hex };
	}
	return null;
}

export function proAnswer(typed: string, context: ProContext): ProAnswer | null {
	const query = typed.trim();
	const written = query.replace(/\s+/g, " ");
	const text = plain(written);
	return (
		madeAnswer(query, text, context) ??
		zoneAnswer(written, text, context) ??
		dateAnswer(text, context) ??
		colorAnswer(text) ??
		baseAnswer(text) ??
		epochAnswer(text, context)
	);
}
