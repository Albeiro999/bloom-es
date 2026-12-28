// Answers typed into the search bar: arithmetic, percentages and unit
// conversions. Nothing here is evaluated as code.

const FUNCTIONS: Record<string, (x: number) => number> = {
	sqrt: Math.sqrt,
	raiz: Math.sqrt,
	abs: Math.abs,
	ln: Math.log,
	log: Math.log10
};
const CONSTANTS: Record<string, number> = { pi: Math.PI, e: Math.E };

/** Letters whose stroke or missing dot is not an accent for Unicode. */
const STROKED: Record<string, string> = { đ: "d", ł: "l", ø: "o", ı: "i" };

/** Lower-cases and drops accents one character at a time, so positions in the
 * result still point at the same place in the original text. */
export function plain(text: string): string {
	// Most names have no accents to drop, and this runs for every one on each key.
	if (/^[ -~]*$/.test(text)) return text.toLowerCase();
	return Array.from(text, (char) => {
		// A Korean syllable comes apart into its letters: all of them would look the same.
		if (/[\uac00-\ud7a3]/.test(char)) return char;
		const letter = Array.from(char.normalize("NFD"))[0].toLowerCase();
		return STROKED[letter] ?? letter;
	}).join("");
}

/** What the user's country puts between thousands: "." in Bolivia, "," in Mexico. */
export const groupMark = (locale?: string) => (locale ? (10_000).toLocaleString(locale)[2] : "");

/** Reads "1.234,5", "1,234.5", "3,5" and "3.5". With one kind of separator, a
 * single one is the decimal mark and repeated ones group thousands; so does a
 * single one where the user's country writes "1.500" for 1500. */
export function parseNumber(raw: string, group = ""): number {
	if (group && raw.includes(group) && /^[1-9]\d{0,2}(?:[.,]\d{3})+$/.test(raw)) {
		return Number(raw.split(group).join("").replace(",", "."));
	}
	const dot = raw.lastIndexOf(".");
	const comma = raw.lastIndexOf(",");
	let decimal = "";
	if (dot !== -1 && comma !== -1) decimal = dot > comma ? "." : ",";
	else if (dot !== -1 && raw.indexOf(".") === dot) decimal = ".";
	else if (comma !== -1 && raw.indexOf(",") === comma) decimal = ",";
	const thousands = decimal === "." ? /,/g : decimal === "," ? /\./g : /[.,]/g;
	return Number(raw.replace(thousands, "").replace(",", "."));
}

/** Removes binary floating point noise (0.1 + 0.2). */
const clean = (n: number) => Number(n.toPrecision(12));

/** The result of an arithmetic expression, or null when the text is not one. */
export function calculate(input: string, locale?: string): number | null {
	const group = groupMark(locale);
	const text = plain(input.replace(/²/g, "^2").replace(/³/g, "^3").normalize("NFKC"))
		.trim()
		.replace(/=$/, "")
		.replace(/×/g, "*")
		.replace(/÷/g, "/")
		.replace(/−/g, "-")
		.replace(/√/g, "sqrt")
		.replace(/π/g, "pi")
		.replace(/([\d)])\s*x\s*(?=[\d(.,-])/g, "$1*")
		.replace(/%\s*(?:de|of|di|von|van|от)\s+/g, "%*");
	if (text.length > 200) return null;
	const tokens = text.match(/\d[\d.,]*|[.,]\d+|[a-z]+|[-+*/^()%]|\S/g);
	// A lone number or word is something to search for, not a sum.
	if (!tokens || tokens.length < 2 || !/\d|pi/.test(text)) return null;

	let at = 0;
	const fail = () => {
		throw new Error("not an expression");
	};
	const take = (token: string) => tokens[at] === token && ++at > 0;

	const primary = (): number => {
		const token = tokens[at++];
		if (token === undefined) return fail() as never;
		if (token === "(") {
			const value = sum();
			// A missing last ")" is fine while the text is still being typed.
			if (!take(")") && at < tokens.length) fail();
			return value;
		}
		if (/^[\d.,]/.test(token)) return parseNumber(token, group);
		if (token in FUNCTIONS) {
			if (tokens[at] !== "(" && !/^\d/.test(tokens[at] ?? "")) fail();
			return FUNCTIONS[token](primary());
		}
		if (token in CONSTANTS) return CONSTANTS[token];
		return fail() as never;
	};
	const power = (): number => {
		const base = primary();
		return take("^") ? base ** signed() : base;
	};
	const signed = (): number => {
		if (take("-")) return -signed();
		if (take("+")) return signed();
		return power();
	};
	/** A product, and whether it is just "N %" (so "200 + 10%" adds 10% of 200). */
	const product = (): { value: number; percent: boolean } => {
		const factor = () => {
			let value = signed();
			let percent = false;
			while (take("%")) {
				value /= 100;
				percent = true;
			}
			return { value, percent };
		};
		let { value, percent } = factor();
		for (;;) {
			if (take("*")) value *= factor().value;
			else if (take("/")) value /= factor().value;
			else if (tokens[at] === "(" || /^[a-z]/.test(tokens[at] ?? "")) value *= factor().value;
			else return { value, percent };
			percent = false;
		}
	};
	const sum = (): number => {
		let total = product().value;
		for (;;) {
			const sign = take("+") ? 1 : take("-") ? -1 : 0;
			if (sign === 0) return total;
			const { value, percent } = product();
			total += sign * (percent ? total * value : value);
		}
	};

	try {
		const value = sum();
		return at === tokens.length && Number.isFinite(value) ? clean(value) : null;
	} catch {
		return null;
	}
}

// Each unit: what it measures, its size in the base unit, and its symbol.
type Unit = [kind: string, size: number, symbol: string];
const UNITS: Record<string, Unit> = {};
const define = (kind: string, size: number, symbol: string, names: string) => {
	for (const name of [plain(symbol), ...names.split(" ")]) {
		if (name) UNITS[name] = [kind, size, symbol];
	}
};
define("length", 0.001, "mm", "milimetro milimetros millimeter millimeters");
define("length", 0.01, "cm", "centimetro centimetros centimeter centimeters");
define("length", 1, "m", "metro metros meter meters");
define("length", 1000, "km", "kilometro kilometros kilometer kilometers");
define("length", 0.0254, "in", "pulgada pulgadas inch inches");
define("length", 0.3048, "ft", "pie pies foot feet");
define("length", 0.9144, "yd", "yarda yardas yard yards");
define("length", 1609.344, "mi", "milla millas mile miles");
define("mass", 1e-6, "mg", "miligramo miligramos milligram milligrams");
define("mass", 0.001, "g", "gr gramo gramos gram grams");
define("mass", 1, "kg", "kilo kilos kilogramo kilogramos kilogram kilograms");
define("mass", 1000, "t", "tonelada toneladas ton tons");
define("mass", 0.028349523125, "oz", "onza onzas ounce ounces");
define("mass", 0.45359237, "lb", "lbs libra libras pound pounds");
define("volume", 0.001, "ml", "mililitro mililitros milliliter milliliters");
define("volume", 1, "L", "litro litros liter liters");
define("volume", 3.785411784, "gal", "galon galones gallon gallons");
define("speed", 1, "km/h", "kmh kph");
define("speed", 1.609344, "mph", "mi/h");
define("speed", 3.6, "m/s", "");
define("data", 1, "B", "byte bytes");
define("data", 1024, "KB", "");
define("data", 1024 ** 2, "MB", "mega megas");
define("data", 1024 ** 3, "GB", "giga gigas");
define("data", 1024 ** 4, "TB", "tera teras");
define("time", 1, "s", "seg segundo segundos sec second seconds");
define("time", 60, "min", "minuto minutos minute minutes");
define("time", 3600, "h", "hora horas hour hours");
define("time", 86400, "d", "dia dias day days");
define("time", 604800, "sem", "semana semanas");
define("time", 604800, "wk", "week weeks");
define("temperature", 1, "°C", "c celsius centigrado centigrados");
define("temperature", 1, "°F", "f fahrenheit");
define("temperature", 1, "K", "kelvin");

/** The names `Intl` knows, for the units of other languages: "kilometer" → "Kilometer". */
const INTL_UNITS: Record<string, string> = {
	millimeter: "mm",
	centimeter: "cm",
	meter: "m",
	kilometer: "km",
	inch: "in",
	foot: "ft",
	yard: "yd",
	mile: "mi",
	gram: "g",
	kilogram: "kg",
	ounce: "oz",
	pound: "lb",
	milliliter: "ml",
	liter: "l",
	gallon: "gal",
	second: "s",
	minute: "min",
	hour: "h",
	day: "d",
	week: "wk"
};
const localUnits: Record<string, Record<string, Unit>> = {};
function unitsOf(locale: string) {
	const known: Record<string, Unit> = {};
	for (const [unit, symbol] of Object.entries(INTL_UNITS)) {
		const names = new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "long" });
		// One, two and five: in Russian or Polish each is another word.
		for (const count of [1, 2, 5]) {
			const name = names.formatToParts(count).find(({ type }) => type === "unit");
			if (name) known[plain(name.value.trim())] = UNITS[symbol];
		}
	}
	return known;
}

export interface Conversion {
	value: number;
	from: string;
	result: number;
	to: string;
}

/** "10 km a millas", "72 f in c", "3 GB en MB"; null when it is not one. */
export function convertUnits(input: string, locale?: string): Conversion | null {
	const match =
		/^(-?\d[\d.,]*)\s*([\p{L}°/]+)\s+(?:a|à|en|to|in|em|para|nach|zu|naar|na|в)\s+([\p{L}°/]+)$/u.exec(
			plain(input.normalize("NFKC")).trim()
		);
	if (!match) return null;
	const size = parseNumber(match[1].replace("-", ""), groupMark(locale));
	const value = match[1].startsWith("-") ? -size : size;
	const unit = (name: string) =>
		UNITS[name] ?? (locale ? (localUnits[locale] ??= unitsOf(locale))[name] : undefined);
	const from = unit(match[2]);
	const to = unit(match[3]);
	if (!from || !to || from === to || from[0] !== to[0] || !Number.isFinite(value)) return null;
	let result = (value * from[1]) / to[1];
	if (from[0] === "temperature") {
		const celsius =
			from[2] === "°F" ? ((value - 32) * 5) / 9 : from[2] === "K" ? value - 273.15 : value;
		result = to[2] === "°F" ? (celsius * 9) / 5 + 32 : to[2] === "K" ? celsius + 273.15 : celsius;
	}
	return { value, from: from[2], result: clean(result), to: to[2] };
}
