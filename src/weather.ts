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
	sunrise: string;
	sunset: string;
}

export interface Forecast {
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
