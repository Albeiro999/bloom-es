// "100 usd a eur". The sum is done here: with the table that comes with Bloom, or
// with the one of the day once the user lets it be downloaded. What is typed never
// leaves the PC.
import { groupMark, parseNumber, plain } from "./math";

export interface Rates {
	/** "2026-12-28" */
	date: string;
	/** When it was downloaded, Unix ms; 0 for the one that comes with Bloom. */
	at: number;
	/** How much of each one a dollar is. */
	perUsd: Record<string, number>;
}

/** Whether the table of the day may be downloaded. Off until it is asked for. */
export const ONLINE_KEY = "bloom-search-currency-online";
// Without the prefix of the settings: it is neither saved in settings.json nor backed up.
const CACHE_KEY = "bloom_fx_rates_cache";
/** The central banks' rates, with no key and no account. The older v1 has no boliviano. */
export const RATES_URL = "https://api.frankfurter.dev/v2/rates?base=USD";
const FRESH_MS = 86_400_000;

export const BASE_RATES: Rates = {
	date: "2026-12-28",
	at: 0,
	// prettier-ignore
	perUsd: {
		USD: 1, AED: 3.6725, ARS: 1629.2, AUD: 1.537, BOB: 11.6697, BRL: 5.6597, CAD: 1.4355,
		CHF: 0.86459, CLP: 1015.47, CNY: 6.683, COP: 3408.28, CRC: 445.9, CZK: 22.917, DKK: 6.9951,
		DOP: 61.348, EGP: 53.879, EUR: 0.93578, GBP: 0.78238, GTQ: 7.6521, HKD: 7.8437, HNL: 26.842,
		HUF: 342.44, IDR: 18431, ILS: 3.3153, INR: 93.06, ISK: 127, JPY: 162.3, KRW: 1337.49,
		MXN: 19.9123, MYR: 4.161, NGN: 1401.28, NIO: 36.624, NOK: 9.9555, NZD: 1.8577, PAB: 0.99959,
		PEN: 3.4919, PHP: 64.275, PLN: 4.1462, PYG: 6184, RON: 5.0049, RUB: 82.14, SAR: 3.75,
		SEK: 10.5131, SGD: 1.3, THB: 34.041, TRY: 51.614, TWD: 33.053, UAH: 44.924, UYU: 41.358,
		VES: 946.94, VND: 25972, ZAR: 17.7871
	}
};

/** What else they are called. The ones that share a name ("pesos") are left out. */
const NAMES: Record<string, string> = Object.create(null);
for (const [code, names] of Object.entries({
	USD: "$ us$ dolar dolares dollar dollars",
	EUR: "€ euro euros",
	GBP: "£ esterlinas",
	JPY: "¥ yen yenes",
	BOB: "bs boliviano bolivianos",
	BRL: "r$ real reales reais",
	PEN: "sol soles",
	PYG: "guarani guaranies",
	CNY: "yuan yuanes",
	INR: "₹ rupia rupias rupee rupees",
	CHF: "franco francos",
	RUB: "₽ rublo rublos ruble rubles",
	KRW: "₩",
	UAH: "₴",
	TRY: "₺",
	VES: "bolivar bolivares"
}))
	for (const name of names.split(" ")) NAMES[name] = code;

function codeOf(name: string, rates: Rates): string | null {
	const code = NAMES[name] ?? name.toUpperCase();
	return rates.perUsd[code] ? code : null;
}

export interface Exchange {
	value: number;
	from: string;
	result: number;
	to: string;
}

const SIGN = "[a-z]{0,2}[$€£¥₹₽₩₴₺]";
const ASKED = new RegExp(
	`^(?:(\\d[\\d.,]*)\\s*([a-z]+|${SIGN})|(${SIGN})\\s*(\\d[\\d.,]*))\\s+(?:a|en|to|in|em|para)\\s+([a-z]+|${SIGN})$`
);

/** "100 usd a eur", "$50 to bob"; null when it is not between two known currencies. */
export function convertCurrency(input: string, rates: Rates, locale?: string): Exchange | null {
	const found = ASKED.exec(plain(input).trim());
	if (!found) return null;
	const value = parseNumber(found[1] ?? found[4], groupMark(locale));
	const from = codeOf(found[2] ?? found[3], rates);
	const to = codeOf(found[5], rates);
	if (!from || !to || from === to || !Number.isFinite(value)) return null;
	return { value, from, result: (value / rates.perUsd[from]) * rates.perUsd[to], to };
}

/** The answer of the server, or null when it is not a table of rates. */
export function readRates(answer: unknown, at: number): Rates | null {
	if (!Array.isArray(answer)) return null;
	const perUsd: Record<string, number> = { USD: 1 };
	let date = "";
	for (const item of answer as { date?: unknown; quote?: unknown; rate?: unknown }[]) {
		const { date: day, quote, rate } = item ?? {};
		if (typeof quote !== "string" || !/^[A-Z]{3}$/.test(quote)) continue;
		if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) continue;
		perUsd[quote] = rate;
		// Each bank has its own day; the euro's stands for the table.
		if (quote === "EUR" && typeof day === "string" && /^\d{4}-\d\d-\d\d$/.test(day)) date = day;
	}
	return date ? { date, at, perUsd } : null;
}

const isRates = (value: Partial<Rates> | null): value is Rates =>
	!!value &&
	/^\d{4}-\d\d-\d\d$/.test(String(value.date)) &&
	typeof value.at === "number" &&
	!!value.perUsd &&
	typeof value.perUsd === "object" &&
	Object.values(value.perUsd).every((rate) => Number.isFinite(rate) && rate > 0) &&
	value.perUsd.USD === 1;

/** The last table downloaded, or the one that comes with Bloom. */
export function savedRates(): Rates {
	try {
		const saved = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null");
		if (isRates(saved)) return saved;
	} catch {
		// The one that comes with Bloom does.
	}
	return BASE_RATES;
}

export const isStale = (rates: Rates, now = Date.now()) => now - rates.at > FRESH_MS;

export async function downloadRates(): Promise<Rates> {
	const response = await fetch(RATES_URL, { signal: AbortSignal.timeout(8000) });
	if (!response.ok) throw new Error(`rates: ${response.status}`);
	const rates = readRates(await response.json(), Date.now());
	if (!rates) throw new Error("rates: unknown answer");
	localStorage.setItem(CACHE_KEY, JSON.stringify(rates));
	return rates;
}
