import { useState, useEffect, useRef, useCallback, type ComponentType } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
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
import { askIpPlace, FORECAST_FIELDS, readForecast, type Forecast, type Place } from "../weather";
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

const REFRESH_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes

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
			// Settings shows it as the city in use.
			if (place.city && place.city !== localStorage.getItem("bloom-weather-city")) {
				localStorage.setItem("bloom-weather-city", place.city);
				invoke("save_setting", { key: "bloom-weather-city", value: place.city }).catch(() => {});
			}
			return place;
		} finally {
			ipLookup = null;
		}
	})();
	return ipLookup;
}

/**
 * Where the weather is for: the city chosen in Settings or, without one, where
 * the IP address says. Null when nobody knows, instead of guessing a place.
 */
async function resolvePlace(): Promise<Place | null> {
	const settings = ((await invoke("load_settings").catch(() => null)) ?? {}) as Record<string, any>;
	const lat = parseFloat(settings["bloom-weather-lat"]);
	const lon = parseFloat(settings["bloom-weather-lon"]);
	if (Number.isFinite(lat) && Number.isFinite(lon)) {
		return { lat, lon, city: settings["bloom-weather-city"] ?? "" };
	}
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
	return data;
}

function readingOf(current: {
	temperature_2m: number;
	weather_code: number;
	is_day: number;
}): WeatherState {
	const weatherConditionKey = conditionKeyForCode(current.weather_code);
	return {
		temperature: Math.round(current.temperature_2m),
		weatherConditionKey,
		weatherIcon: getWeatherIcon(weatherConditionKey, current.is_day === 1)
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

export function useWeather(enabled: boolean) {
	useTranslation();
	const [temperature, setTemperature] = useState<number | null>(() => {
		const cached = localStorage.getItem("bloom-weather-cached-temp");
		return cached !== null ? Number(cached) : null;
	});
	const [weatherConditionKey, setWeatherConditionKey] = useState<string>(() =>
		conditionKeyFromCache(localStorage.getItem("bloom-weather-cached-condition") || "")
	);
	const [weatherIcon, setWeatherIcon] = useState<ComponentType<LucideProps>>(() => Thermometer);
	const [cityName, setCityName] = useState<string>(
		() => localStorage.getItem("bloom-weather-city") || ""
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

	// Core fetch + refresh logic
	const doFetch = useCallback(async () => {
		if (!enabledRef.current) return;
		const myId = ++requestId.current;

		try {
			const place = await resolvePlace();
			if (!place) {
				// Nothing to show; the Weather panel invites to choose a city.
				if (myId === requestId.current) setTemperature(null);
				return;
			}
			const data = await askOpenMeteo(
				place,
				tempUnitRef.current,
				"&current=temperature_2m,weather_code,is_day"
			);
			if (myId !== requestId.current) return;
			apply(readingOf(data.current));
			if (place.city) setCityName(place.city);
		} catch (e) {
			console.warn("Weather fetch failed:", e);
		}
	}, [apply]);

	useEffect(() => {
		if (!enabled) return;
		readingListeners.add(apply);
		return () => void readingListeners.delete(apply);
	}, [enabled, apply]);

	// Load cached values from Tauri settings on mount
	useEffect(() => {
		invoke("load_settings")
			.then((settings: any) => {
				const cachedTemp =
					settings["bloom-weather-cached-temp"] ??
					localStorage.getItem("bloom-weather-cached-temp");
				if (cachedTemp !== undefined && cachedTemp !== null) {
					setTemperature(Number(cachedTemp));
				}
				const cachedCond =
					settings["bloom-weather-cached-condition"] ??
					localStorage.getItem("bloom-weather-cached-condition");
				if (cachedCond) {
					const conditionKey = conditionKeyFromCache(String(cachedCond));
					setWeatherConditionKey(conditionKey);
					// Which one was not kept: go by the clock until the first reading.
					const hour = new Date().getHours();
					setWeatherIcon(() => getWeatherIcon(conditionKey, hour >= 6 && hour < 19));
				}
				const savedUnit = settings["bloom-temp-unit"] ?? localStorage.getItem("bloom-temp-unit");
				if (savedUnit) {
					setTempUnit(String(savedUnit));
				}
				const savedCity =
					settings["bloom-weather-city"] ?? localStorage.getItem("bloom-weather-city");
				if (savedCity) {
					setCityName(String(savedCity));
				}
			})
			.catch(() => {});
	}, []);

	// Listen for temp unit changes
	useEffect(() => {
		const unlisten = listen<{ key: string; value: any }>("settings-changed", (event) => {
			const { key, value } = event.payload;
			if (key === "bloom-temp-unit") {
				setTempUnit(value === "fahrenheit" ? "fahrenheit" : "celsius");
			}
		});
		const unlistenExternal = listen<{ key: string; value: any }>(
			"settings-external-changed",
			(event) => {
				const { key, value } = event.payload;
				if (key === "bloom-temp-unit") {
					setTempUnit(value === "fahrenheit" ? "fahrenheit" : "celsius");
				}
			}
		);
		return () => {
			unlisten.then((fn) => fn());
			unlistenExternal.then((fn) => fn());
		};
	}, []);

	// Listen for instant refresh from Settings
	useEffect(() => (enabled ? onPlaceChange(doFetch) : undefined), [enabled, doFetch]);

	// Listen for city name changes from Settings
	useEffect(() => {
		const unlisten = listen<{ key: string; value: any }>("settings-changed", (event) => {
			const { key, value } = event.payload;
			if (key === "bloom-weather-city") {
				setCityName(String(value || ""));
			}
		});
		return () => {
			unlisten.then((fn) => fn());
		};
	}, []);

	// Now, when the unit changes, every 30 minutes and when the internet comes back
	useEffect(() => {
		if (!enabled) return;
		doFetch();
		const interval = setInterval(doFetch, REFRESH_INTERVAL_MS);
		// Bloom often starts before the Wi-Fi connects.
		window.addEventListener("online", doFetch);
		return () => {
			clearInterval(interval);
			window.removeEventListener("online", doFetch);
		};
	}, [enabled, tempUnit, doFetch]);

	return {
		temperature,
		weatherCondition: weatherConditionKey ? t(weatherConditionKey) : "",
		weatherIcon,
		cityName,
		tempUnit
	};
}

/** The forecast is asked for only by the open panel, and kept this long. */
const FORECAST_FRESH_MS = 30 * 60 * 1000;
/** Without a connection, an older one is still better than nothing up to here. */
const FORECAST_USABLE_MS = 3 * 60 * 60 * 1000;

let kept: { key: string; forecast: Forecast } | null = null;

const keptFor = (ms: number) => kept !== null && Date.now() - kept.forecast.at < ms;

export type ForecastState =
	| { status: "loading" | "no-place" | "failed" }
	| { status: "ready"; forecast: Forecast };

/** The forecast for the Weather panel, and a way to ask for it again. */
export function useForecast(): [ForecastState, () => void] {
	const [state, setState] = useState<ForecastState>(() =>
		kept && keptFor(FORECAST_USABLE_MS)
			? { status: "ready", forecast: kept.forecast }
			: { status: "loading" }
	);
	const requestId = useRef(0);

	const load = useCallback(async () => {
		const myId = ++requestId.current;
		const show = (next: ForecastState) => {
			if (myId === requestId.current) setState(next);
		};
		const unit = localStorage.getItem("bloom-temp-unit") ?? "celsius";
		const place = await resolvePlace();
		if (!place) return show({ status: "no-place" });

		const key = `${place.lat},${place.lon},${unit}`;
		const same = kept?.key === key;
		if (kept && same && keptFor(FORECAST_FRESH_MS)) {
			return show({ status: "ready", forecast: kept.forecast });
		}
		// Numbers of another place or unit must not stay while the new ones come.
		if (!same) show({ status: "loading" });
		try {
			const data = await askOpenMeteo(place, unit, FORECAST_FIELDS);
			kept = { key, forecast: readForecast(data, place.city, Date.now()) };
			const reading = readingOf(data.current);
			readingListeners.forEach((listener) => listener(reading));
			show({ status: "ready", forecast: kept.forecast });
		} catch (e) {
			console.warn("Forecast fetch failed:", e);
			if (!same || !keptFor(FORECAST_USABLE_MS)) show({ status: "failed" });
		}
	}, []);

	useEffect(() => {
		load();
		const stop = onPlaceChange(load);
		return () => {
			requestId.current++;
			stop();
		};
	}, [load]);
	useSettingsSync({ "bloom-temp-unit": { set: load, defaultValue: "celsius" } });

	return [state, load];
}
