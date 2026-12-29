import {
	hexToRgb,
	oklchToRgb,
	rgba,
	rgbToHex,
	rgbToOklch,
	semanticPalette,
	type Rgb
} from "./colorEngine";
import { lightAt, skyOf } from "./components/WeatherScene";
import { hourOf, readKeptForecast, type Reading } from "./weather";

export interface CircadianTarget {
	/** 0, white light, to 1, the color of a sunset. */
	warmth: number;
	/** 0, as the theme is, to 1, the least light. */
	dim: number;
}

const LIGHTS: Record<ReturnType<typeof lightAt>[0], CircadianTarget> = {
	night: { warmth: 0.55, dim: 1 },
	dawn: { warmth: 0.7, dim: 0.4 },
	day: { warmth: 0, dim: 0 },
	dusk: { warmth: 1, dim: 0.5 }
};

/** The light that goes with an hour of the day, all of them in hours: 6.5 is half past six. */
export function circadianTarget(hour: number, sunrise: number, sunset: number): CircadianTarget {
	const [from, to, share] = lightAt(hour, sunrise, sunset);
	const between = (key: keyof CircadianTarget) =>
		LIGHTS[from][key] + (LIGHTS[to][key] - LIGHTS[from][key]) * share;
	return { warmth: between("warmth"), dim: between("dim") };
}

export interface WeatherTint {
	/** In degrees of OKLCH. */
	hue: number;
	/** 0, none of it, to 1. */
	amount: number;
}

/** The color the sky of a WMO code leaves on things. A clear one leaves none. */
export function weatherTint(wmoCode: number): WeatherTint {
	const { rain, snow, fog, storm, cover } = skyOf(wmoCode);
	if (storm) return { hue: 295, amount: 1 };
	if (snow) return { hue: 215, amount: 0.4 + snow * 0.4 };
	if (rain) return { hue: 250, amount: 0.4 + rain * 0.5 };
	if (fog) return { hue: 270, amount: 0.35 };
	return { hue: 245, amount: cover * 0.3 };
}

const WARM_HUE = 62;
/** The most color either of them puts on the glass: it is still the theme's. */
const MOST_CHROMA = 0.034;
/** Black has no color: this is how far from it a tint starts to show. */
const DARK_LIFT = 0.19;
/** What the least light takes from light glass. */
const LIGHT_DIM = 0.07;

/** A color of the glass under that light and that sky. */
export function tintGlass(glass: Rgb, sun: CircadianTarget | null, sky: WeatherTint | null): Rgb {
	const [L, C, h] = rgbToOklch(glass);
	const pull = [
		{ hue: h, chroma: C },
		{ hue: WARM_HUE, chroma: (sun?.warmth ?? 0) * MOST_CHROMA },
		{ hue: sky?.hue ?? 0, chroma: (sky?.amount ?? 0) * MOST_CHROMA }
	];
	const along = (axis: (radians: number) => number) =>
		pull.reduce((sum, { hue, chroma }) => sum + chroma * axis((hue * Math.PI) / 180), 0);
	const [a, b] = [along(Math.cos), along(Math.sin)];
	const added = Math.max(pull[1].chroma, pull[2].chroma) / MOST_CHROMA;
	if (added === 0 && !sun?.dim) return glass;
	const lightness = L > 0.5 ? L - LIGHT_DIM * (sun?.dim ?? 0) : Math.max(L, DARK_LIFT * added);
	return oklchToRgb([lightness, Math.hypot(a, b), (Math.atan2(b, a) * 180) / Math.PI]);
}

/** "rgba(0, 0, 0, 0.8)" as theme.ts writes it. */
function readRgba(text: string): { color: Rgb; alpha: number } | null {
	const parts = /^rgba?\(([^)]+)\)$/.exec(text.trim())?.[1].split(",").map(Number);
	if (!parts || parts.length < 3 || parts.some(Number.isNaN)) return null;
	const [r, g, b, alpha = 1] = parts;
	return { color: [r / 255, g / 255, b / 255], alpha };
}

/**
 * The theme's variables under that light, from the ones theme.ts has put. The text and the
 * rest of the tokens are worked out again over the new glass, so they read as before.
 */
export function tintTheme(
	read: (name: string) => string,
	light: boolean,
	sun: CircadianTarget | null,
	sky: WeatherTint | null
): Record<string, string> | null {
	const resting = readRgba(read("--bloom-bg"));
	const expanded = readRgba(read("--bloom-bg-expanded"));
	const solid = read("--bloom-bg-solid").trim();
	const accent = read("--bloom-accent").trim();
	if (!resting || !expanded || ![solid, accent].every((hex) => /^#[0-9a-f]{6}$/i.test(hex)))
		return null;
	const tint = (color: Rgb) => tintGlass(color, sun, sky);
	const was = hexToRgb(solid);
	const now = tint(was);
	if (now === was) return null;
	const { surface, ink, secondary, tokens } = semanticPalette(now, hexToRgb(accent), light);
	return {
		...tokens,
		"--bloom-bg": rgba(tint(resting.color), resting.alpha),
		"--bloom-bg-expanded": rgba(tint(expanded.color), expanded.alpha),
		"--bloom-bg-solid": rgbToHex(surface),
		"--bloom-text": rgbToHex(ink),
		"--bloom-text-muted": secondary
	};
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Weather older than this says nothing about now. */
const WEATHER_MS = 3 * 60 * 60 * 1000;
/** Without a forecast: the sun of an equinox, near enough anywhere. */
const PLAIN_DAY = { sunrise: 6.2, sunset: 18.3 };

/** The sun of today where the weather is from. Only what is already saved is read: this never
 * asks anybody where the PC is. */
function sunNow(now: number): CircadianTarget {
	const forecast = readKeptForecast(
		localStorage.getItem("weather-forecast-cache"),
		now,
		// It moves a couple of minutes a day.
		7 * DAY_MS
	)?.forecast;
	const local = new Date(now);
	let hour = local.getHours() + local.getMinutes() / 60;
	let { sunrise, sunset } = PLAIN_DAY;
	if (forecast) {
		const there = new Date(now + forecast.utcOffset * 1000);
		const today = there.toISOString().slice(0, 10);
		const day =
			forecast.daily.find(({ date }) => date === today) ??
			forecast.daily[forecast.daily.length - 1];
		const [up, down] = [hourOf(day?.sunrise ?? ""), hourOf(day?.sunset ?? "")];
		// Beyond the polar circle there are days without one.
		if (up < down) {
			hour = there.getUTCHours() + there.getUTCMinutes() / 60;
			[sunrise, sunset] = [up, down];
		}
	}
	return circadianTarget(hour, sunrise, sunset);
}

function skyNow(now: number): WeatherTint | null {
	try {
		const reading = JSON.parse(localStorage.getItem("weather-reading") ?? "null") as Reading | null;
		const fresh = reading && now - reading.at >= 0 && now - reading.at < WEATHER_MS;
		return fresh && Number.isFinite(reading.code) ? weatherTint(reading.code) : null;
	} catch {
		return null;
	}
}

const EVERY_MS = 10 * 60 * 1000;

/**
 * Keeps this window in the light of the hour, of the weather or of both, until the returned
 * function is called. It goes over the theme and not into it: a sheet with `!important`
 * wins over what theme.ts writes on `<html>`, which stays there to start from.
 */
export function followTheSun(wants: { sun: boolean; weather: boolean }): () => void {
	const root = document.documentElement;
	const sheet = document.createElement("style");
	sheet.id = "bloom-circadian";
	document.head.append(sheet);
	const apply = () => {
		const now = Date.now();
		const variables = tintTheme(
			(name) => root.style.getPropertyValue(name),
			root.classList.contains("light-mode"),
			wants.sun ? sunNow(now) : null,
			wants.weather ? skyNow(now) : null
		);
		const css = variables
			? `:root{${Object.entries(variables)
					.map(([name, value]) => `${name}:${value}!important`)
					.join(";")}}`
			: "";
		if (sheet.textContent !== css) sheet.textContent = css;
	};
	apply();
	const timer = setInterval(apply, EVERY_MS);
	const observer = new MutationObserver(apply);
	observer.observe(root, { attributes: true, attributeFilter: ["style", "class"] });
	return () => {
		clearInterval(timer);
		observer.disconnect();
		sheet.remove();
	};
}
