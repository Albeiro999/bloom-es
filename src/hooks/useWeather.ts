import { useState, useEffect, useRef, useCallback, type ComponentType } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { listen } from "../tauriEvent";
import {
	Sun,
	Moon,
	Cloud,
	CloudRain,
	CloudSnow,
	CloudLightning,
	CloudFog,
	CloudDrizzle,
	CloudMoon,
	CloudSun,
	Thermometer,
	type LucideProps
} from "lucide-react";
import { t, useTranslation } from "../i18n";
import {
	askIpPlace,
	FORECAST_FIELDS,
	isStale,
	mayAskIpPlace,
	offsetOfLongitude,
	readForecast,
	readKeptForecast,
	readMetNorway,
	type Forecast,
	type KeptForecast,
	type Place,
	type Reading
} from "../weather";
import { getBootSettings } from "./settingsBus";
import { useSettingsSync } from "./useSettingsSync";

// WMO weather interpretation codes
// https://open-meteo.com/en/docs#weathervariables
const WMO_CODES: Record<number, string> = {
	0: "weather.conditions.clear",
	1: "weather.conditions.mostlyClear",
	2: "weather.conditions.partlyCloudy",
	3: "weather.conditions.overcast",
	45: "weather.conditions.fog",
	48: "weather.conditions.fog",
	51: "weather.conditions.drizzle",
	53: "weather.conditions.drizzle",
	55: "weather.conditions.drizzle",
	56: "weather.conditions.freezingDrizzle",
	57: "weather.conditions.freezingDrizzle",
	61: "weather.conditions.rain",
	63: "weather.conditions.rain",
	65: "weather.conditions.rain",
	66: "weather.conditions.freezingRain",
	67: "weather.conditions.freezingRain",
	71: "weather.conditions.snow",
	73: "weather.conditions.snow",
	75: "weather.conditions.snow",
	77: "weather.conditions.snow",
	80: "weather.conditions.showers",
	81: "weather.conditions.showers",
	82: "weather.conditions.showers",
	85: "weather.conditions.snowShowers",
	86: "weather.conditions.snowShowers",
	95: "weather.conditions.thunderstorm",
	96: "weather.conditions.thunderstorm",
	99: "weather.conditions.thunderstorm"
};

// Condition values cached before i18n held English labels; map them back to
// keys so an upgraded install keeps the right label and icon until the next
// successful fetch.
const LEGACY_CONDITION_KEYS: Record<string, string> = {
	Clear: "weather.conditions.clear",
	"Mostly Clear": "weather.conditions.mostlyClear",
	"Partly Cloudy": "weather.conditions.partlyCloudy",
	Overcast: "weather.conditions.overcast",
	Foggy: "weather.conditions.fog",
	Drizzle: "weather.conditions.drizzle",
	"Freezing Drizzle": "weather.conditions.freezingDrizzle",
	Rainy: "weather.conditions.rain",
	"Freezing Rain": "weather.conditions.freezingRain",
	Snowy: "weather.conditions.snow",
	"Rain Showers": "weather.conditions.showers",
	"Snow Showers": "weather.conditions.snowShowers",
	Stormy: "weather.conditions.thunderstorm",
	Unknown: "weather.conditions.unknown"
};

function conditionKeyFromCache(value: string): string {
	if (!value || value.startsWith("weather.conditions.")) return value;
	return LEGACY_CONDITION_KEYS[value] ?? value;
}

/** Condition key (i18n) for a WMO code. */
export function conditionKeyForCode(code: number): string {
	return WMO_CODES[code] || "weather.conditions.unknown";
}

const REFRESH_INTERVAL_MS = 60 * 60 * 1000;
/** Looking at the Island asks again for a reading older than this. */
const LOOKED_AT_MS = 30 * 60 * 1000;
/** How often the age is checked, and how long a failed request is left alone. */
const TICK_MS = 5 * 60 * 1000;
const RETRY_MS = 30 * 60 * 1000;

// Without the `bloom-` prefix, as the IP place: not settings.
const READING_KEY = "weather-reading";
const OFFSET_KEY = "weather-utc-offset";

const keyOf = (place: Place, unit: string) => `${place.lat},${place.lon},${unit}`;

function savedReading(): Reading | null {
	try {
		return JSON.parse(localStorage.getItem(READING_KEY) ?? "null");
	} catch {
		return null;
	}
}

/** How far from UTC the place was the last time Open-Meteo said. */
function savedOffset({ lat, lon }: Place): number {
	const [where, offset] = (localStorage.getItem(OFFSET_KEY) ?? "").split("|");
	return where === `${lat},${lon}` ? Number(offset) : offsetOfLongitude(lon);
}

// Where the IP address says the PC is, asked at most once a day. It is not a
// setting: without the `bloom-` prefix it stays out of settings.json, exports
// and profiles.
const IP_LOCATION_KEY = "weather-ip-location";
const IP_LOCATION_TTL_MS = 24 * 60 * 60 * 1000;

interface WeatherState {
	temperature: number | null;
	weatherConditionKey: string;
	weatherIcon: ComponentType<LucideProps>;
}

function getWeatherIcon(conditionKey: string, isDay = true): ComponentType<LucideProps> {
	switch (conditionKey) {
		case "weather.conditions.clear":
		case "weather.conditions.mostlyClear":
			return isDay ? Sun : Moon;
		case "weather.conditions.partlyCloudy":
			return isDay ? CloudSun : CloudMoon;
		case "weather.conditions.overcast":
			return Cloud;
		case "weather.conditions.fog":
			return CloudFog;
		case "weather.conditions.drizzle":
		case "weather.conditions.freezingDrizzle":
			return CloudDrizzle;
		case "weather.conditions.rain":
		case "weather.conditions.showers":
		case "weather.conditions.freezingRain":
			return CloudRain;
		case "weather.conditions.snow":
		case "weather.conditions.snowShowers":
			return CloudSnow;
		case "weather.conditions.thunderstorm":
			return CloudLightning;
		default:
			return Thermometer;
	}
}

/** Icon for a WMO code (the sun or the moon depending on `isDay`). */
export function weatherIconForCode(code: number, isDay = true): ComponentType<LucideProps> {
	return getWeatherIcon(conditionKeyForCode(code), isDay);
}

function savedIpPlace(): (Place & { at: number }) | null {
	try {
		const saved = JSON.parse(localStorage.getItem(IP_LOCATION_KEY) ?? "null");
		return Number.isFinite(saved?.lat) && Number.isFinite(saved?.lon) ? saved : null;
	} catch {
		return null;
	}
}

let ipLookup: Promise<Place | null> | null = null;

function lookUpIpPlace(): Promise<Place | null> {
	ipLookup ??= (async () => {
		try {
			const place = await askIpPlace();
			if (!place) return null;
			localStorage.setItem(IP_LOCATION_KEY, JSON.stringify({ ...place, at: Date.now() }));
			return place;
		} finally {
			ipLookup = null;
		}
	})();
	return ipLookup;
}

/** The user asks for the city of their connection, in place of the chosen one. */
export async function findMyCity(): Promise<Place | null> {
	await invoke("save_setting", { key: "bloom-weather-ip-allowed", value: "true" });
	const place = await lookUpIpPlace();
	// Not found: the chosen one stays.
	if (!place) return null;
	for (const key of ["bloom-weather-lat", "bloom-weather-lon", "bloom-weather-city"])
		await invoke("save_setting", { key, value: null });
	void emit("weather-refresh");
	return place;
}

/** The city of the connection, while it is the one in use. It is no setting: the
 * city the user chose is never written over. */
export function useIpCity(): string {
	const read = () => savedIpPlace()?.city ?? "";
	const [city, setCity] = useState(read);
	useEffect(() => {
		const update = () => setCity(read());
		// Another window writes it.
		window.addEventListener("storage", update);
		const stop = onPlaceChange(update);
		return () => {
			window.removeEventListener("storage", update);
			stop();
		};
	}, []);
	return city;
}

/**
 * Where the weather is for: the city chosen in Settings or, if the user asked for
 * it, the one of their connection. Null when nobody knows, instead of guessing.
 */
async function resolvePlace(): Promise<Place | null> {
	const settings = (getBootSettings() ??
		(await invoke("load_settings").catch(() => null)) ??
		{}) as Record<string, any>;
	const lat = parseFloat(settings["bloom-weather-lat"]);
	const lon = parseFloat(settings["bloom-weather-lon"]);
	if (Number.isFinite(lat) && Number.isFinite(lon)) {
		return { lat, lon, city: settings["bloom-weather-city"] ?? "" };
	}
	if (!mayAskIpPlace(settings)) return null;
	const saved = savedIpPlace();
	if (saved && Date.now() - saved.at < IP_LOCATION_TTL_MS) return saved;
	return (await lookUpIpPlace()) ?? saved;
}

/** Settings announces another city or, with `true`, that it is to be found out again. */
function onPlaceChange(reload: () => void) {
	const unlisten = listen<unknown>("weather-refresh", ({ payload }) => {
		if (payload === true) localStorage.removeItem(IP_LOCATION_KEY);
		reload();
	});
	return () => {
		unlisten.then((fn) => fn());
	};
}

async function askOpenMeteo(place: Place, unit: string, fields: string) {
	const response = await fetch(
		`https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&timezone=auto${fields}` +
			(unit === "fahrenheit" ? "&temperature_unit=fahrenheit" : "")
	);
	if (!response.ok) throw new Error(`Weather API returned ${response.status}`);
	const data = await response.json();
	if (typeof data?.current?.temperature_2m !== "number") {
		throw new Error("Invalid weather API response shape");
	}
	localStorage.setItem(OFFSET_KEY, `${place.lat},${place.lon}|${data.utc_offset_seconds}`);
	return data;
}

/** The second service, asked from Rust: it wants the program to say its name. */
async function askMetNorway(place: Place, unit: string): Promise<Forecast> {
	const raw = await invoke<string>("fetch_weather_met_norway", {
		lat: place.lat,
		lon: place.lon
	});
	return readMetNorway(
		JSON.parse(raw),
		{ ...place, fahrenheit: unit === "fahrenheit", utcOffset: savedOffset(place) },
		Date.now()
	);
}

async function askReading(place: Place, unit: string): Promise<Reading> {
	const stamp = { at: Date.now(), key: keyOf(place, unit) };
	try {
		const { current } = await askOpenMeteo(
			place,
			unit,
			"&current=temperature_2m,weather_code,is_day"
		);
		return { ...stamp, ...readingOf(current) };
	} catch (e) {
		console.warn("Open-Meteo failed, asking MET Norway:", e);
		const { temperature, code, hourly } = await askMetNorway(place, unit);
		return { ...stamp, temperature, code, isDay: hourly[0].isDay };
	}
}

function readingOf(current: { temperature_2m: number; weather_code: number; is_day: number }) {
	return {
		temperature: Math.round(current.temperature_2m),
		code: current.weather_code,
		isDay: current.is_day === 1
	};
}

function stateOf({ temperature, code, isDay }: Reading): WeatherState {
	const weatherConditionKey = conditionKeyForCode(code);
	return {
		temperature,
		weatherConditionKey,
		weatherIcon: getWeatherIcon(weatherConditionKey, isDay)
	};
}

// The panel hands its reading to the status widget, so both show the same number.
const readingListeners = new Set<(reading: WeatherState) => void>();

async function persistWeather(temp: number | null, condition: string): Promise<void> {
	if (temp !== null) {
		invoke("save_setting", {
			key: "bloom-weather-cached-temp",
			value: temp
		}).catch(() => {});
	}
	if (condition) {
		invoke("save_setting", {
			key: "bloom-weather-cached-condition",
			value: condition
		}).catch(() => {});
	}
}

/** `active`: the Island is open or under the pointer. */
export function useWeather(enabled: boolean, active = false) {
	useTranslation();
	const [temperature, setTemperature] = useState<number | null>(() => {
		const cached = localStorage.getItem("bloom-weather-cached-temp");
		return cached !== null ? Number(cached) : null;
	});
	const [weatherConditionKey, setWeatherConditionKey] = useState<string>(() =>
		conditionKeyFromCache(localStorage.getItem("bloom-weather-cached-condition") || "")
	);
	const [weatherIcon, setWeatherIcon] = useState<ComponentType<LucideProps>>(() => {
		// Which one was not kept: go by the clock until the first reading.
		const hour = new Date().getHours();
		return getWeatherIcon(weatherConditionKey, hour >= 6 && hour < 19);
	});
	const [cityName, setCityName] = useState<string>(
		() => localStorage.getItem("bloom-weather-city") || savedIpPlace()?.city || ""
	);
	const [tempUnit, setTempUnit] = useState<string>(
		() => localStorage.getItem("bloom-temp-unit") || "celsius"
	);

	const tempUnitRef = useRef(tempUnit);
	tempUnitRef.current = tempUnit;

	const enabledRef = useRef(enabled);
	enabledRef.current = enabled;

	// Only the newest request may apply its result (a slower old one could carry the wrong unit).
	const requestId = useRef(0);

	const apply = useCallback((reading: WeatherState) => {
		setTemperature(reading.temperature);
		setWeatherConditionKey(reading.weatherConditionKey);
		setWeatherIcon(() => reading.weatherIcon);
		persistWeather(reading.temperature, reading.weatherConditionKey);
	}, []);

	const failedAt = useRef(0);

	// Asks only if the reading is older than `maxAge`, or of another place or unit.
	const doFetch = useCallback(
		async (maxAge = REFRESH_INTERVAL_MS) => {
			if (!enabledRef.current) return;
			const myId = ++requestId.current;

			try {
				const place = await resolvePlace();
				if (!place) {
					// Nothing to show; the Weather panel invites to choose a city.
					if (myId === requestId.current) setTemperature(null);
					return;
				}
				const unit = tempUnitRef.current;
				let reading = savedReading();
				if (isStale(reading, keyOf(place, unit), Date.now(), maxAge)) {
					reading = await askReading(place, unit);
					localStorage.setItem(READING_KEY, JSON.stringify(reading));
				}
				if (myId !== requestId.current) return;
				failedAt.current = 0;
				apply(stateOf(reading!));
				if (place.city) setCityName(place.city);
			} catch (e) {
				failedAt.current = Date.now();
				console.warn("Weather fetch failed:", e);
			}
		},
		[apply]
	);

	useEffect(() => {
		if (!enabled) return;
		readingListeners.add(apply);
		return () => void readingListeners.delete(apply);
	}, [enabled, apply]);

	useSettingsSync({
		"bloom-temp-unit": {
			set: (value) => setTempUnit(value === "fahrenheit" ? "fahrenheit" : "celsius"),
			defaultValue: "celsius"
		},
		"bloom-weather-city": {
			set: (value) => setCityName(String(value)),
			defaultValue: "",
			raw: true
		}
	});

	// Listen for instant refresh from Settings
	useEffect(() => (enabled ? onPlaceChange(() => void doFetch()) : undefined), [enabled, doFetch]);

	// Now and when the unit changes, once an hour, and when the internet comes back
	useEffect(() => {
		if (!enabled) return;
		void doFetch();
		const tick = () => {
			if (Date.now() - failedAt.current >= RETRY_MS) void doFetch();
		};
		const interval = setInterval(tick, TICK_MS);
		// Bloom often starts before the Wi-Fi connects.
		const online = () => void doFetch();
		window.addEventListener("online", online);
		return () => {
			clearInterval(interval);
			window.removeEventListener("online", online);
		};
	}, [enabled, tempUnit, doFetch]);

	useEffect(() => {
		if (enabled && active) void doFetch(LOOKED_AT_MS);
	}, [enabled, active, doFetch]);

	return {
		temperature,
		weatherCondition: weatherConditionKey ? t(weatherConditionKey) : "",
		weatherIcon,
		cityName,
		tempUnit
	};
}

/** The forecast is asked for only by the open panel, and kept this long. */
const FORECAST_FRESH_MS = REFRESH_INTERVAL_MS;
/** Without a connection, an older one is still better than nothing up to here. */
const FORECAST_USABLE_MS = 24 * 60 * 60 * 1000;
// Without the `bloom-` prefix, as the reading: Bloom starts with no connection too.
const FORECAST_KEY = "weather-forecast-cache";

let kept: KeptForecast | null = readKeptForecast(
	typeof localStorage === "undefined" ? null : localStorage.getItem(FORECAST_KEY),
	Date.now(),
	FORECAST_USABLE_MS
);

const keptFor = (ms: number) => kept !== null && Date.now() - kept.forecast.at < ms;

export type ForecastState =
	| { status: "loading" | "no-place" | "failed" }
	| { status: "ready"; forecast: Forecast };

/** The forecast for the Weather panel, and a way to ask for it again now. */
export function useForecast(): [ForecastState, () => Promise<void>] {
	const [state, setState] = useState<ForecastState>(() =>
		kept && keptFor(FORECAST_USABLE_MS)
			? { status: "ready", forecast: kept.forecast }
			: { status: "loading" }
	);
	const requestId = useRef(0);

	const load = useCallback(async (maxAge = FORECAST_FRESH_MS) => {
		const myId = ++requestId.current;
		const show = (next: ForecastState) => {
			if (myId === requestId.current) setState(next);
		};
		const unit = localStorage.getItem("bloom-temp-unit") ?? "celsius";
		const place = await resolvePlace();
		if (!place) return show({ status: "no-place" });

		const key = `${place.lat},${place.lon},${unit}`;
		const same = kept?.key === key;
		if (kept && same && keptFor(maxAge)) {
			return show({ status: "ready", forecast: kept.forecast });
		}
		// Numbers of another place or unit must not stay while the new ones come.
		if (!same) show({ status: "loading" });
		try {
			let forecast: Forecast;
			let isDay: boolean;
			try {
				const data = await askOpenMeteo(place, unit, FORECAST_FIELDS);
				forecast = readForecast(data, place.city, Date.now());
				isDay = data.current.is_day === 1;
			} catch (e) {
				console.warn("Open-Meteo failed, asking MET Norway:", e);
				forecast = await askMetNorway(place, unit);
				isDay = forecast.hourly[0].isDay;
			}
			kept = { key, forecast };
			localStorage.setItem(FORECAST_KEY, JSON.stringify(kept));
			const { temperature, code } = forecast;
			const reading: Reading = { at: Date.now(), key, temperature, code, isDay };
			localStorage.setItem(READING_KEY, JSON.stringify(reading));
			readingListeners.forEach((listener) => listener(stateOf(reading)));
			show({ status: "ready", forecast: kept.forecast });
		} catch (e) {
			console.warn("Forecast fetch failed:", e);
			if (!same || !keptFor(FORECAST_USABLE_MS)) show({ status: "failed" });
		}
	}, []);

	useEffect(() => {
		void load();
		const stop = onPlaceChange(() => void load());
		const online = () => void load();
		window.addEventListener("online", online);
		return () => {
			requestId.current++;
			window.removeEventListener("online", online);
			stop();
		};
	}, [load]);
	useSettingsSync({ "bloom-temp-unit": { set: () => load(), defaultValue: "celsius" } });
	const refresh = useCallback(() => load(0), [load]);

	return [state, refresh];
}
