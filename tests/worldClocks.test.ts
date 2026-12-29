import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorldClocks } from "../src/components/WorldClocks";
import {
	CALENDARS,
	MAX_CLOCKS,
	cityName,
	clockAt,
	isSecondCalendar,
	isTimeZone,
	offsetLabel,
	parseClocks,
	searchZones,
	secondDate,
	secondDay,
	timeZones,
	zoneOffset
} from "../src/worldClocks";

const winter = new Date("2026-01-15T12:00:00Z");
const summer = new Date("2026-07-15T12:00:00Z");

describe("zones", () => {
	test("parseClocks keeps valid, unique, at most three", () => {
		const list = ["Europe/Madrid", "Nope/Nowhere", 4, "Europe/Madrid", "Asia/Tokyo"];
		expect(parseClocks(JSON.stringify(list))).toEqual(["Europe/Madrid", "Asia/Tokyo"]);
		const many = ["America/La_Paz", "Europe/Madrid", "Asia/Tokyo", "Europe/Paris"];
		expect(parseClocks(JSON.stringify(many))).toHaveLength(MAX_CLOCKS);
		for (const bad of [null, "", "{", '{"a":1}', "3"]) expect(parseClocks(bad)).toEqual([]);
		expect(isTimeZone("")).toBe(false);
		expect(timeZones().length).toBeGreaterThan(100);
		expect(cityName("America/Argentina/Buenos_Aires")).toBe("Buenos Aires");
	});

	test("offsets follow daylight saving and odd zones", () => {
		expect(zoneOffset("America/La_Paz", winter)).toBe(-240);
		expect(zoneOffset("America/La_Paz", summer)).toBe(-240);
		expect(zoneOffset("Europe/Madrid", winter)).toBe(60);
		expect(zoneOffset("Europe/Madrid", summer)).toBe(120);
		expect(zoneOffset("Asia/Kolkata", winter)).toBe(330);
		expect(zoneOffset("Asia/Kathmandu", winter)).toBe(345);
		expect(zoneOffset("UTC", new Date("2026-01-15T00:00:00.500Z"))).toBe(0);
	});

	test("clockAt says the day before or after", () => {
		const home = "America/La_Paz";
		const late = new Date("2026-01-16T02:00:00Z");
		const tokyo = clockAt("Asia/Tokyo", late, { locale: "en-US", hour24: true, home });
		expect(tokyo).toEqual({ time: "11:00", diffMinutes: 780, dayShift: 1 });
		const back = clockAt(home, late, { locale: "en-US", hour24: true, home: "Asia/Tokyo" });
		expect(back.dayShift).toBe(-1);
		expect(clockAt(home, late, { locale: "en-US", hour24: false, home }).time).toMatch(/10:00/);
	});

	test("labels", () => {
		expect(offsetLabel(180, "en")).toBe("+3 h");
		expect(offsetLabel(-240, "en")).toBe("−4 h");
		expect(offsetLabel(330, "en")).toBe("+5:30 h");
		expect(offsetLabel(0, "en")).toBe("");
	});

	test("search ignores case and accents, city prefixes first", () => {
		expect(searchZones("LA PAZ", "es")[0]).toBe("America/La_Paz");
		expect(searchZones("mádrid", "es")).toEqual(["Europe/Madrid"]);
		expect(cityName(searchZones("par", "es")[0]).toLowerCase().startsWith("par")).toBe(true);
		expect(searchZones("europe", "es", 3)).toHaveLength(3);
		expect(searchZones("  ", "es")).toEqual([]);
	});

	test("finds a city by its country, and by the name it has now", () => {
		expect(searchZones("japon", "es")).toContain("Asia/Tokyo");
		expect(searchZones("Bolivia", "en")).toContain("America/La_Paz");
		for (const [now, before] of [
			["Kyiv", "Europe/Kiev"],
			["Kolkata", "Asia/Calcutta"]
		])
			expect(cityName(before)).toBe(now);
		const [found] = searchZones("kolkata", "es");
		expect(cityName(found)).toBe("Kolkata");
	});
});

describe("second calendar", () => {
	const date = new Date(2026, 11, 28, 12);

	test("knows the six calendars on a fixed date", () => {
		const long = Object.fromEntries(CALENDARS.map((c) => [c, secondDate(date, c, "en-US")]));
		expect(long.hebrew).toMatch(/18 Tevet 5787/);
		expect(long.persian).toMatch(/Dey 7, 1405/);
		expect(long["islamic-civil"]).toMatch(/Rajab 18, 1448/);
		expect(long.indian).toMatch(/Pausa 7, 1948/);
		expect(long.buddhist).toMatch(/December 28, 2569/);
		expect(long.chinese).toMatch(/20/);
		expect(secondDay(date, "chinese", "en-US")).toBe("20");
		expect(secondDay(date, "hebrew", "en-US")).toBe("18");
		expect(isSecondCalendar("persian")).toBe(true);
		expect(isSecondCalendar("julian")).toBe(false);
	});
});

test("the component draws its rows", () => {
	const html = renderToStaticMarkup(
		createElement(WorldClocks, {
			zones: ["Europe/Madrid"],
			onZonesChange: () => {},
			hour24: true,
			calendar: "hebrew",
			onCalendarChange: () => {},
			day: new Date(2026, 11, 28, 12).getTime()
		})
	);
	expect(html).toContain("Madrid");
	expect(html).toContain("5787");
});
