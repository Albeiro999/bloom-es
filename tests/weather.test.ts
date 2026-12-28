import { expect, test } from "bun:test";
import {
	askIpPlace,
	hourOf,
	lookAhead,
	readForecast,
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

test("the place comes from the first service that knows it", async () => {
	const realFetch = globalThis.fetch;
	const answers: Record<string, () => Response> = {};
	globalThis.fetch = (async (url: string) =>
		answers[new URL(url).host]()) as unknown as typeof fetch;
	try {
		// One sends its numbers as text, the other as numbers.
		answers["get.geojs.io"] = () => Response.json({ latitude: "-16.5", longitude: "-68.15" });
		expect(await askIpPlace()).toEqual({ lat: -16.5, lon: -68.15, city: "" });
		answers["get.geojs.io"] = () => Response.json({ latitude: "nil", longitude: "nil" });
		answers["ipapi.co"] = () =>
			Response.json({ latitude: -17.4, longitude: -66.2, city: "Cochabamba" });
		expect(await askIpPlace()).toEqual({ lat: -17.4, lon: -66.2, city: "Cochabamba" });
		answers["ipapi.co"] = () => new Response("blocked", { status: 403 });
		expect(await askIpPlace()).toBeNull();
	} finally {
		globalThis.fetch = realFetch;
	}
});
