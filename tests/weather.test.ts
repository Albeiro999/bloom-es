import { describe, expect, test } from "bun:test";
import {
	askIpPlace,
	mayAskIpPlace,
	hourOf,
	lookAhead,
	isStale,
	offsetOfLongitude,
	readForecast,
	readKeptForecast,
	readMetNorway,
	wmoOfSymbol,
	type OpenMeteoForecast
} from "../src/weather";

const days = ["2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30"];
const hours = days.flatMap((day) =>
	Array.from({ length: 24 }, (_, hour) => `${day}T${String(hour).padStart(2, "0")}:00`)
);
const ANSWER: OpenMeteoForecast = {
	latitude: -16.55,
	utc_offset_seconds: -14400,
	current: {
		temperature_2m: 17.6,
		apparent_temperature: 18.2,
		relative_humidity_2m: 38,
		wind_speed_10m: 8.4,
		weather_code: 51,
		is_day: 1
	},
	hourly: {
		time: hours,
		temperature_2m: hours.map((_, i) => i / 10),
		weather_code: hours.map(() => 2),
		is_day: hours.map((_, i) => (i % 24 >= 6 && i % 24 < 19 ? 1 : 0))
	},
	daily: {
		time: days,
		weather_code: days.map(() => 61),
		temperature_2m_max: days.map((_, i) => 20.4 + i),
		temperature_2m_min: days.map((_, i) => 3.5 + i),
		sunrise: days.map((day) => `${day}T05:59`),
		sunset: days.map((day) => `${day}T19:06`)
	}
};
const forecast = readForecast(ANSWER, "La Paz", 0);

test("rounds the numbers and keeps the code", () => {
	expect(forecast).toMatchObject({
		temperature: 18,
		feelsLike: 18,
		humidity: 38,
		windKmh: 8,
		code: 51
	});
	expect(forecast.daily[0]).toMatchObject({ min: 4, max: 20, sunset: "2026-12-25T19:06" });
});

test("counts the next hours and days by the clock of the place", () => {
	// 15:52 UTC is 11:52 in La Paz.
	const { hour, hours: next, days: week } = lookAhead(forecast, Date.UTC(2026, 11, 25, 15, 52));
	expect(hour).toBeCloseTo(11.87, 2);
	expect(next.map(({ time }) => time.slice(11, 13)).join()).toBe("12,13,14,15,16,17,18");
	expect(week.map(({ date }) => date)).toEqual(days.slice(0, 5));
});

test("goes on past midnight", () => {
	// 03:30 UTC on the 26th is still 23:30 on the 25th there.
	const late = lookAhead(forecast, Date.UTC(2026, 11, 26, 3, 30));
	expect(late.hours[0].time).toBe("2026-12-26T00:00");
	expect(late.days[0].date).toBe("2026-12-25");
	// Kept from the day before: today is the first one again.
	expect(lookAhead(forecast, Date.UTC(2026, 11, 26, 5, 0)).days[0].date).toBe("2026-12-26");
});

test("reads the clock of a time", () => {
	expect(hourOf("2026-12-25T05:45")).toBe(5.75);
});

test("the place is the one GeoJS says, if it knows", async () => {
	const realFetch = globalThis.fetch;
	const answer = (response: Response) => {
		globalThis.fetch = (async () => response) as unknown as typeof fetch;
		return askIpPlace();
	};
	try {
		// It sends its numbers as text.
		expect(await answer(Response.json({ latitude: "-16.5", longitude: "-68.15" }))).toEqual({
			lat: -16.5,
			lon: -68.15,
			city: ""
		});
		expect(await answer(Response.json({ latitude: "nil", longitude: "nil" }))).toBeNull();
		expect(await answer(new Response("blocked", { status: 403 }))).toBeNull();
	} finally {
		globalThis.fetch = realFetch;
	}
});

test("the connection is only asked about with permission", () => {
	expect(mayAskIpPlace({})).toBe(false);
	expect(mayAskIpPlace({ "bloom-weather-ip-allowed": "true" })).toBe(true);
	// From before the permission: it was found that way, and stays.
	expect(mayAskIpPlace({ "bloom-weather-city": "Oruro" })).toBe(true);
	expect(
		mayAskIpPlace({ "bloom-weather-city": "Oruro", "bloom-weather-ip-allowed": "false" })
	).toBe(false);
});

test("a reading is asked again when old, or of another place or unit", () => {
	const reading = { at: 1000, key: "a", temperature: 1, code: 0, isDay: true };
	expect(isStale(null, "a", 1000, 60)).toBe(true);
	expect(isStale(reading, "a", 1059, 60)).toBe(false);
	expect(isStale(reading, "a", 1060, 60)).toBe(true);
	expect(isStale(reading, "b", 1001, 60)).toBe(true);
	// A clock set back does not keep it forever.
	expect(isStale(reading, "a", 500, 60)).toBe(true);
});

test("MET Norway's symbols as WMO codes", () => {
	const of = (symbols: string[]) => symbols.map(wmoOfSymbol);
	expect(of(["clearsky_day", "fair_night", "partlycloudy_polartwilight", "cloudy", "fog"])).toEqual(
		[0, 1, 2, 3, 45]
	);
	expect(of(["lightrain", "rain", "heavyrainshowers_day", "lightsnow", "sleet"])).toEqual([
		61, 63, 82, 71, 66
	]);
	expect(of(["lightssleetshowersandthunder_day", "something"])).toEqual([95, -1]);
});

describe("readMetNorway", () => {
	const entry = (time: string, temperature: number, symbol_code: string) => ({
		time,
		data: {
			instant: {
				details: { air_temperature: temperature, relative_humidity: 40.4, wind_speed: 5 }
			},
			next_1_hours: { summary: { symbol_code } }
		}
	});
	const data = {
		properties: {
			timeseries: [
				entry("2026-12-25T15:00:00Z", 10, "rain"),
				entry("2026-12-25T16:00:00Z", 12, "clearsky_day"),
				// Already the next day in UTC, still the 25th at the place.
				entry("2026-12-26T02:00:00Z", 2, "clearsky_night")
			]
		}
	};
	const place = { lat: -16.5, lon: -68, city: "La Paz", fahrenheit: false, utcOffset: -14400 };
	const at = Date.parse("2026-12-25T15:30:00Z");

	test("maps to the panel's forecast, by the place's own days", () => {
		const forecast = readMetNorway(data, place, at);
		expect(forecast).toMatchObject({
			source: "met-norway",
			south: true,
			temperature: 10,
			feelsLike: 10,
			code: 63,
			windKmh: 18,
			humidity: 40
		});
		expect(forecast.hourly[0]).toEqual({
			time: "2026-12-25T11:00",
			temperature: 10,
			code: 63,
			isDay: true
		});
		expect(forecast.hourly[2].isDay).toBe(false);
		expect(forecast.daily).toEqual([
			{ date: "2026-12-25", code: 0, min: 2, max: 12, sunrise: "", sunset: "" }
		]);
	});
	test("in Fahrenheit, with the offset of the longitude", () => {
		expect(offsetOfLongitude(-68)).toBe(-18000);
		expect(readMetNorway(data, { ...place, fahrenheit: true }, at).temperature).toBe(50);
	});
	test("throws on another shape", () => {
		expect(() => readMetNorway({} as never, place, at)).toThrow();
	});
});

test("the kept forecast is used while it is whole and recent", () => {
	const DAY = 86_400_000;
	const now = Date.UTC(2026, 11, 28);
	const kept = (at: number) =>
		JSON.stringify({ key: "a", forecast: { at, utcOffset: 0, hourly: [], daily: [] } });
	expect(readKeptForecast(kept(now - 1000), now, DAY)?.key).toBe("a");
	expect(readKeptForecast(kept(now - DAY), now, DAY)).toBeNull();
	// The clock was moved back.
	expect(readKeptForecast(kept(now + 1000), now, DAY)).toBeNull();
	for (const bad of [null, "", "{", "null", '{"key":"a"}']) {
		expect(readKeptForecast(bad, now, DAY)).toBeNull();
	}
});
