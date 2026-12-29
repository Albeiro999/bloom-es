import { afterAll, describe, expect, test } from "bun:test";
import {
	formatBytes,
	formatHourLabel,
	formatPercent,
	freshDefaults,
	isSouthernZone,
	loadRegion,
	systemRegion,
	windSpeed,
	windUnit
} from "../src/regional";
import { getFormatLocale, setLocale } from "../src/i18n";

const region = {
	locale_tag: "en-GB",
	use_24h: true,
	first_day_of_week: 1,
	temp_unit: "c" as const,
	wind_unit: "mph" as const
};

const globals = globalThis as { window?: unknown };
const before = globals.window;
afterAll(() => {
	globals.window = before;
});

describe("freshDefaults", () => {
	test("fills only what is not saved", () => {
		expect(freshDefaults(region, {})).toEqual({
			"bloom-time-format-24h": "true",
			"bloom-calendar-monday-first": "true",
			"bloom-temp-unit": "celsius"
		});
		expect(
			freshDefaults(
				{ ...region, use_24h: false, first_day_of_week: 6, temp_unit: "f" },
				{ "bloom-time-format-24h": "true" }
			)
		).toEqual({ "bloom-calendar-monday-first": "false", "bloom-temp-unit": "fahrenheit" });
	});
});

describe("wind", () => {
	test("auto and unknown follow Windows, and km/h without it", () => {
		expect(windUnit("ms", "mph")).toBe("ms");
		expect(windUnit("auto", "mph")).toBe("mph");
		expect(windUnit("knots", null)).toBe("kmh");
	});
	test("converts and rounds", () => {
		expect(windSpeed(36, "kmh")).toBe(36);
		expect(windSpeed(36, "mph")).toBe(22);
		expect(windSpeed(36, "ms")).toBe(10);
	});
});

test("loadRegion asks once, and its tag formats only its own language", async () => {
	let calls = 0;
	globals.window = {
		__TAURI_INTERNALS__: {
			invoke: async () => {
				calls++;
				return region;
			}
		}
	};
	expect(getFormatLocale()).toBe("en");
	await Promise.all([loadRegion(), loadRegion()]);
	expect(calls).toBe(1);
	expect(systemRegion()).toEqual(region);
	expect(getFormatLocale()).toBe("en-GB");
	region.locale_tag = "es-BO";
	expect(getFormatLocale()).toBe("en");
	region.locale_tag = "not a tag!";
	expect(getFormatLocale()).toBe("en");
});

describe("numbers as each language writes them", () => {
	afterAll(() => setLocale("en"));
	// Whatever kind of space Intl puts before the unit.
	const plain = (text: string) => text.replace(/\s/g, " ");

	test("in French", async () => {
		await setLocale("fr");
		expect(plain(formatPercent(0.86))).toBe("86 %");
		expect(plain(formatBytes(1.5 * 1024 ** 3))).toBe("1,5 Go");
		expect(formatHourLabel(15, true)).toEqual({ hour: "15", unit: "h" });
	});

	test("in English", async () => {
		await setLocale("en");
		expect(formatPercent(0.86)).toBe("86%");
		expect(plain(formatBytes(1.5 * 1024 ** 3))).toBe("1.5 GB");
		expect(formatBytes(-1)).toBe("0B");
		expect(formatHourLabel(15, false)).toEqual({ hour: "3", unit: "pm" });
	});

	test("the moon grows by the side of the world the clock is on", () => {
		expect(["America/La_Paz", "Australia/Sydney"].map(isSouthernZone)).toEqual([true, true]);
		expect(["Europe/Madrid", "America/Mexico_City"].map(isSouthernZone)).toEqual([false, false]);
	});
});
