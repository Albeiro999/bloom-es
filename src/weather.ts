// The forecast as the Weather panel needs it: Open-Meteo's answer, and what is
// still ahead of it by the clock of the place.

export interface HourPoint {
	/** "2026-12-25T15:00", local to the place. */
	time: string;
	temperature: number;
	code: number;
	isDay: boolean;
}

export interface DayPoint {
	/** "2026-12-25", local to the place. */
	date: string;
	code: number;
	min: number;
	max: number;
	/** Empty when the service does not say (MET Norway). */
	sunrise: string;
	sunset: string;
}

export interface Forecast {
	source: "open-meteo" | "met-norway";
	city: string;
	/** When it was read, ms. */
	at: number;
	/** Seconds the place is ahead of UTC. */
	utcOffset: number;
	south: boolean;
	temperature: number;
	feelsLike: number;
	code: number;
	windKmh: number;
	humidity: number;
	hourly: HourPoint[];
	daily: DayPoint[];
}

export interface Place {
	lat: number;
	lon: number;
	city: string;
}

/** Where GeoJS says the internet connection is. */
export async function askIpPlace(): Promise<Place | null> {
	try {
		const response = await fetch("https://get.geojs.io/v1/ip/geo.json", {
			signal: AbortSignal.timeout(8000)
		});
		const { latitude, longitude, city } = await response.json();
		const lat = parseFloat(latitude);
		const lon = parseFloat(longitude);
		return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon, city: city ?? "" } : null;
	} catch {
		return null;
	}
}

/**
 * Whether the user let Bloom ask where their connection is. Before there was a
 * permission it was asked without one: who already has a city from it keeps it.
 */
export function mayAskIpPlace(settings: Record<string, unknown>): boolean {
	const allowed = settings["bloom-weather-ip-allowed"];
	return allowed == null ? !!settings["bloom-weather-city"] : String(allowed) === "true";
}

/** What Open-Meteo answers to `FORECAST_FIELDS`. */
export interface OpenMeteoForecast {
	latitude: number;
	utc_offset_seconds: number;
	current: {
		temperature_2m: number;
		apparent_temperature: number;
		relative_humidity_2m: number;
		wind_speed_10m: number;
		weather_code: number;
		is_day: number;
	};
	hourly: { time: string[]; temperature_2m: number[]; weather_code: number[]; is_day: number[] };
	daily: {
		time: string[];
		weather_code: number[];
		temperature_2m_max: number[];
		temperature_2m_min: number[];
		sunrise: string[];
		sunset: string[];
	};
}

export const FORECAST_FIELDS =
	"&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day" +
	"&hourly=temperature_2m,weather_code,is_day" +
	"&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset&forecast_days=6";

export function readForecast(data: OpenMeteoForecast, city: string, at: number): Forecast {
	const { current, hourly, daily } = data;
	return {
		source: "open-meteo",
		city,
		at,
		utcOffset: data.utc_offset_seconds,
		south: data.latitude < 0,
		temperature: Math.round(current.temperature_2m),
		feelsLike: Math.round(current.apparent_temperature),
		code: current.weather_code,
		windKmh: Math.round(current.wind_speed_10m),
		humidity: Math.round(current.relative_humidity_2m),
		hourly: hourly.time.map((time, i) => ({
			time,
			temperature: Math.round(hourly.temperature_2m[i]),
			code: hourly.weather_code[i],
			isDay: hourly.is_day[i] === 1
		})),
		daily: daily.time.map((date, i) => ({
			date,
			code: daily.weather_code[i],
			min: Math.round(daily.temperature_2m_min[i]),
			max: Math.round(daily.temperature_2m_max[i]),
			sunrise: daily.sunrise[i],
			sunset: daily.sunset[i]
		}))
	};
}

/** "2026-12-25T15:19" -> 15.32 */
export function hourOf(clock: string): number {
	return Number(clock.slice(11, 13)) + Number(clock.slice(14, 16)) / 60;
}

/** The next seven hours and five days, today first, at the moment `now`. */
export function lookAhead({ utcOffset, hourly, daily }: Forecast, now: number) {
	// The place's wall clock, written the way Open-Meteo writes its times.
	const clock = new Date(now + utcOffset * 1000).toISOString().slice(0, 16);
	return {
		hour: hourOf(clock),
		hours: hourly.filter(({ time }) => time > clock).slice(0, 7),
		days: daily.filter(({ date }) => date >= clock.slice(0, 10)).slice(0, 5)
	};
}

/** The last reading for the status widget, kept to not ask again at every start. */
export interface Reading {
	at: number;
	/** Place and unit it is of. */
	key: string;
	temperature: number;
	code: number;
	isDay: boolean;
}

export const isStale = (reading: Reading | null, key: string, now: number, maxAge: number) =>
	!reading || reading.key !== key || !(now - reading.at >= 0 && now - reading.at < maxAge);

/** The last forecast, for the panel to have something without a connection. */
export interface KeptForecast {
	/** Place and unit it is of. */
	key: string;
	forecast: Forecast;
}

/** What was kept, or null when it is damaged or older than `maxAge`. */
export function readKeptForecast(
	raw: string | null,
	now: number,
	maxAge: number
): KeptForecast | null {
	try {
		const kept = JSON.parse(raw ?? "null") as KeptForecast | null;
		const { at, hourly, daily, utcOffset } = kept?.forecast ?? ({} as Partial<Forecast>);
		const whole =
			typeof kept?.key === "string" &&
			typeof at === "number" &&
			typeof utcOffset === "number" &&
			Array.isArray(hourly) &&
			Array.isArray(daily);
		return whole && now - at >= 0 && now - at < maxAge ? kept : null;
	} catch {
		return null;
	}
}

/** MET Norway's "compact" answer, only what is read of it. */
export interface MetNorwayForecast {
	properties: {
		timeseries: {
			time: string;
			data: {
				instant: {
					details: { air_temperature: number; relative_humidity: number; wind_speed: number };
				};
				next_1_hours?: { summary: { symbol_code: string } };
				next_6_hours?: { summary: { symbol_code: string } };
			};
		}[];
	};
}

/** "lightrainshowers_day" -> the WMO code closest to it, -1 if unknown. */
export function wmoOfSymbol(symbol: string): number {
	const name = symbol.split("_")[0];
	if (name.includes("thunder")) return 95;
	const sky: Record<string, number> = {
		clearsky: 0,
		fair: 1,
		partlycloudy: 2,
		cloudy: 3,
		fog: 45
	};
	if (name in sky) return sky[name];
	const [, strength, kind, showers] =
		/^(light|heavy)?(rain|sleet|snow)(showers)?$/.exec(name) ?? [];
	if (!kind) return -1;
	const step = strength === "light" ? 0 : strength === "heavy" ? 2 : 1;
	if (kind === "rain") return showers ? 80 + step : 61 + step * 2;
	if (kind === "snow") return showers ? (step === 2 ? 86 : 85) : 71 + step * 2;
	// Sleet has no code of its own.
	return showers ? (step === 2 ? 86 : 85) : step === 2 ? 67 : 66;
}

/** MET does not say the place's time zone: the sun's hour is close enough. */
export const offsetOfLongitude = (lon: number) => Math.round(lon / 15) * 3600;

export interface MetPlace extends Place {
	fahrenheit: boolean;
	utcOffset: number;
}

/** MET Norway's answer as the Forecast the panel draws. Throws on another shape. */
export function readMetNorway(data: MetNorwayForecast, place: MetPlace, at: number): Forecast {
	const { utcOffset, fahrenheit } = place;
	const series = data?.properties?.timeseries;
	if (typeof series?.[0]?.data?.instant?.details?.air_temperature !== "number") {
		throw new Error("Invalid MET Norway response shape");
	}
	const degrees = (c: number) => Math.round(fahrenheit ? (c * 9) / 5 + 32 : c);
	const points = series.flatMap((entry) => {
		const symbol = (entry.data.next_1_hours ?? entry.data.next_6_hours)?.summary.symbol_code;
		if (!symbol) return [];
		const time = new Date(Date.parse(entry.time) + utcOffset * 1000).toISOString().slice(0, 16);
		const hour = Number(time.slice(11, 13));
		return {
			start: Date.parse(entry.time),
			time,
			details: entry.data.instant.details,
			temperature: degrees(entry.data.instant.details.air_temperature),
			code: wmoOfSymbol(symbol),
			// Cloud and rain come without "_day" or "_night".
			isDay: /_(night|polartwilight)$/.test(symbol)
				? false
				: symbol.endsWith("_day") || (hour >= 6 && hour < 19)
		};
	});
	const current = points.filter((point) => point.start <= at).pop() ?? points[0];
	if (!current) throw new Error("Invalid MET Norway response shape");
	const days = new Map<string, typeof points>();
	for (const point of points) {
		const date = point.time.slice(0, 10);
		days.set(date, [...(days.get(date) ?? []), point]);
	}
	const fromNoon = (time: string) => Math.abs(hourOf(time) - 12);
	return {
		source: "met-norway",
		city: place.city,
		at,
		utcOffset,
		south: place.lat < 0,
		temperature: current.temperature,
		feelsLike: current.temperature,
		code: current.code,
		windKmh: Math.round(current.details.wind_speed * 3.6),
		humidity: Math.round(current.details.relative_humidity),
		hourly: points.map(({ time, temperature, code, isDay }) => ({
			time,
			temperature,
			code,
			isDay
		})),
		daily: [...days].slice(0, 6).map(([date, list]) => ({
			date,
			code: list.reduce((a, b) => (fromNoon(b.time) < fromNoon(a.time) ? b : a)).code,
			min: Math.min(...list.map((point) => point.temperature)),
			max: Math.max(...list.map((point) => point.temperature)),
			sunrise: "",
			sunset: ""
		}))
	};
}
