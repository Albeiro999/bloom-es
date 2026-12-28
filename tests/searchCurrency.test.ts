import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
	BASE_RATES,
	convertCurrency,
	downloadRates,
	isStale,
	readRates,
	savedRates
} from "../src/search/currency";

const convert = (text: string, locale = "es-BO") => convertCurrency(text, BASE_RATES, locale);

describe("the exchange", () => {
	test("by code, by name and by sign", () => {
		const euros = 100 * BASE_RATES.perUsd.EUR;
		for (const text of [
			"100 usd a eur",
			"100 USD to EUR",
			"100 dólares en euros",
			"$100 a €",
			"100€ a usd"
		].slice(0, 4)) {
			expect(convert(text)).toMatchObject({ value: 100, from: "USD", to: "EUR" });
			expect(convert(text)!.result).toBeCloseTo(euros, 8);
		}
		expect(convert("100€ a usd")).toMatchObject({ from: "EUR", to: "USD" });
		expect(convert("50 eur to bob")).toMatchObject({ value: 50, from: "EUR", to: "BOB" });
		expect(convert("200 brl en usd")!.result).toBeCloseTo(200 / BASE_RATES.perUsd.BRL, 8);
	});
	test("numbers as the country writes them", () => {
		expect(convert("1.500 usd a bob")!.value).toBe(1500);
		expect(convert("1.500 usd a mxn", "es-MX")!.value).toBe(1.5);
	});
	test("what is not one", () => {
		for (const text of [
			"100 usd",
			"usd a eur",
			"100 km a millas",
			"100 usd a usd",
			"100 xyz a eur",
			"10 a constructor",
			"100 pesos a usd"
		])
			expect(convert(text)).toBeNull();
	});
});

describe("the table", () => {
	const real = { fetch: globalThis.fetch, storage: globalThis.localStorage };
	let kept: Record<string, string>;
	beforeEach(() => {
		kept = {};
		globalThis.localStorage = {
			getItem: (key: string) => kept[key] ?? null,
			setItem: (key: string, value: string) => void (kept[key] = value)
		} as unknown as Storage;
	});
	afterEach(() => {
		globalThis.fetch = real.fetch;
		globalThis.localStorage = real.storage;
	});
	const answer = [
		{ date: "2027-01-02", base: "USD", quote: "EUR", rate: 0.9 },
		{ date: "2027-01-01", base: "USD", quote: "BOB", rate: 12 },
		{ date: "2027-01-01", base: "USD", quote: "BAD", rate: -1 },
		{ date: "2027-01-01", base: "USD", quote: "AAVE", rate: 1 },
		null
	];
	const serve = (response: Response) =>
		(globalThis.fetch = (async () => response) as unknown as typeof fetch);

	test("only what makes sense is read", () => {
		expect(readRates(answer, 5)).toEqual({
			date: "2027-01-02",
			at: 5,
			perUsd: { USD: 1, EUR: 0.9, BOB: 12 }
		});
		for (const bad of [null, {}, [], "x", [{ quote: "EUR", rate: 1 }]])
			expect(readRates(bad, 5)).toBeNull();
	});
	test("a downloaded one is kept, and a broken one is not", async () => {
		expect(savedRates()).toBe(BASE_RATES);
		serve(Response.json(answer));
		const rates = await downloadRates();
		expect(savedRates()).toEqual(rates);
		expect(isStale(rates)).toBe(false);
		expect(isStale(BASE_RATES)).toBe(true);

		serve(new Response("no", { status: 500 }));
		await expect(downloadRates()).rejects.toThrow();
		expect(savedRates()).toEqual(rates);
		expect(Object.keys(kept).some((key) => key.startsWith("bloom-"))).toBe(false);
		for (const broken of [
			"{",
			"null",
			'{"date":"2027-01-01","at":1,"perUsd":{"USD":1,"EUR":"x"}}'
		]) {
			kept.bloom_fx_rates_cache = broken;
			expect(savedRates()).toBe(BASE_RATES);
		}
	});
});
