import { useEffect, useState, type CSSProperties } from "react";
import { useSettingsSync } from "../hooks/useSettingsSync";
import Belt from "../weatherArt/belt.svg?react";
import Cumulus from "../weatherArt/cumulus.svg?react";
import Deck from "../weatherArt/deck.svg?react";
import Stars from "../weatherArt/stars.svg?react";
import {
	LANDSCAPE_KEY,
	loadLandscape,
	parseLandscape,
	readyLandscape,
	type Landscape
} from "./scenes";
import "./WeatherScene.css";

type Phase = "night" | "dawn" | "day" | "dusk";

const COLORS = {
	//           night      dawn       day        dusk
	top: ["#050919", "#2b4187", "#1557a6", "#232a66"],
	middle: ["#0f1a40", "#9783bb", "#4a98de", "#a5568f"],
	low: ["#2a3a72", "#ffc6a1", "#c2e5f7", "#ffb473"],
	// The same sky behind a lid of clouds
	"top-grey": ["#0a0e1b", "#4a5478", "#57687a", "#3a3c5c"],
	"middle-grey": ["#151c30", "#8d8aa5", "#8195a6", "#77647f"],
	"low-grey": ["#252f49", "#cbb9b9", "#b7c5cf", "#b99292"],
	snow: ["#b4c2e8", "#fff1e5", "#ffffff", "#ffc4ac"],
	"snow-low": ["#7787bf", "#f4cbbf", "#e6f1fb", "#f08f86"],
	shade: ["#6f7cc0", "#8d90d2", "#8fb0e0", "#8a86d8"],
	rock: ["#323d6b", "#6f6189", "#7d7a8c", "#7a4a6e"],
	range: ["#1a2449", "#65577f", "#616d5e", "#5a3a63"],
	"range-shade": ["#111935", "#4b4372", "#4b5953", "#3f2a52"],
	plain: ["#101838", "#4a3f66", "#8f6836", "#3f2947"],
	"plain-low": ["#070b1d", "#1b1937", "#2d2017", "#150e26"],
	figure: ["#080d20", "#221d40", "#2d2017", "#1a1230"],
	haze: ["#2f4079", "#f7c2ac", "#cfe7f6", "#ff9f86"],
	// The lit edge of the plain, and the glow of the sun
	crest: ["#26336a", "#8a6a86", "#d3a354", "#8a4f6a"],
	sun: ["#aebeff", "#ffb98a", "#ffe6ad", "#ff8f52"],
	cloud: ["#46548a", "#ffe3d3", "#ffffff", "#ffc0a8"],
	"cloud-shade": ["#2f3b6b", "#c39bb9", "#c3d6ea", "#b9688f"],
	"cloud-deep": ["#1a2342", "#75749c", "#7c8c9c", "#544669"]
};
const PHASES: Phase[] = ["night", "dawn", "day", "dusk"];

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const mix = (a: string, b: string, share: number) =>
	share <= 0 ? a : `color-mix(in oklab, ${a}, ${b} ${Math.round(share * 100)}%)`;

/** The two lights an hour is between, and how far it is from the first. */
export function lightAt(hour: number, sunrise: number, sunset: number): [Phase, Phase, number] {
	const stops: [number, Phase][] = [
		[-24, "night"],
		[sunrise - 1.2, "night"],
		[sunrise - 0.1, "dawn"],
		[sunrise + 0.6, "dawn"],
		[sunrise + 2.2, "day"],
		[sunset - 2.2, "day"],
		[sunset - 0.4, "dusk"],
		[sunset + 0.3, "dusk"],
		[sunset + 1.3, "night"],
		[48, "night"]
	];
	const next = stops.findIndex(([at]) => at > hour);
	const [from, to] = [stops[next - 1], stops[next]];
	return [from[1], to[1], from[1] === to[1] ? 0 : (hour - from[0]) / (to[0] - from[0])];
}

/** How far the sun or, at night, the moon is on its way: 0 rising, 1 setting. */
export function wayAcross(hour: number, sunrise: number, sunset: number) {
	const isDay = hour >= sunrise && hour < sunset;
	const day = sunset - sunrise;
	const way = isDay ? (hour - sunrise) / day : ((hour - sunset + 24) % 24) / (24 - day);
	return { isDay, way };
}

/** What a WMO code puts in the sky, 0 to 1. */
export function skyOf(code: number) {
	const rain =
		{ 51: 0.3, 53: 0.4, 55: 0.5, 56: 0.4, 57: 0.5, 61: 0.6, 63: 0.8, 66: 0.7, 80: 0.7, 81: 0.85 }[
			code
		] ?? ([65, 67, 82, 95, 96, 99].includes(code) ? 1 : 0);
	const snow = { 71: 0.5, 73: 0.75, 75: 1, 77: 0.5, 85: 0.7, 86: 1 }[code] ?? 0;
	return {
		rain,
		snow,
		fog: code === 45 || code === 48,
		storm: code >= 95,
		cover: [0, 0.15, 0.5][code] ?? 1
	};
}

const SYNODIC_MONTH = 29.530588853;
/** 0 new moon, 0.5 full, from a known new moon (6 January 2000, 18:14 UTC). */
const moonAge = (now: number) => ((now / 86_400_000 - 10962.76) / SYNODIC_MONTH) % 1;

function Moon({ south }: { south: boolean }) {
	// Never quite new, so there is always a moon to see.
	const age = Math.min(0.93, Math.max(0.07, moonAge(Date.now())));
	const waxing = age < 0.5;
	const bulge = Math.cos(age * 2 * Math.PI) * (waxing ? 1 : -1);
	const R = 8.5;
	return (
		<svg
			viewBox="-12 -12 24 24"
			style={{ transform: `rotate(-24deg) scaleX(${waxing === south ? -1 : 1})` }}
		>
			<circle r={R} fill="#c9d6ff" opacity="0.12" />
			<path
				fill="#f4f1e4"
				d={`M0 ${-R}A${R} ${R} 0 0 1 0 ${R}A${Math.abs(bulge) * R} ${R} 0 0 ${bulge * (waxing ? 1 : -1) > 0 ? 0 : 1} 0 ${-R}`}
			/>
			<path
				fill="#c3bda9"
				opacity="0.5"
				d="M-3.6-2.6a2.3 2.3 0 1 0 .1 0zM1.6-4.4a1.5 1.5 0 1 0 .1 0zM2.6 1.2a2 2 0 1 0 .1 0zM-1.6 3.4a1.2 1.2 0 1 0 .1 0z"
			/>
		</svg>
	);
}

const chosenLandscape = () => parseLandscape(localStorage.getItem(LANDSCAPE_KEY));
const failed = (error: unknown) => console.error("Could not load the landscape:", error);

// Before the first render, so the land is there when the sky is.
loadLandscape(chosenLandscape()).catch(failed);

/** The drawing of a landscape. While another one comes, the last one stays. */
function useLandscape(forced?: Landscape) {
	const [chosen, setChosen] = useState(chosenLandscape);
	useSettingsSync({
		[LANDSCAPE_KEY]: {
			set: (value: unknown) => setChosen(parseLandscape(value)),
			defaultValue: "andes"
		}
	});
	const id = forced ?? chosen;
	const [art, setArt] = useState(() => readyLandscape(id));
	useEffect(() => {
		let wanted = true;
		loadLandscape(id).then((next) => wanted && setArt(next), failed);
		return () => {
			wanted = false;
		};
	}, [id]);
	return readyLandscape(id) ?? art;
}

export interface WeatherSceneProps {
	/** WMO weather code. */
	code: number;
	/** Local hour of the place, 0 to 24. */
	hour: number;
	sunrise: number;
	sunset: number;
	/** The southern hemisphere sees the moon the other way round. */
	south: boolean;
	/** The one of the settings, unless it is said here. */
	landscape?: Landscape;
}

/** The sky over a landscape, for a time of day and a kind of weather. */
export function WeatherScene({ code, hour, sunrise, sunset, south, landscape }: WeatherSceneProps) {
	const land = useLandscape(landscape);
	const { rain, snow, fog, storm, cover } = skyOf(code);
	const { isDay, way } = wayAcross(hour, sunrise, sunset);
	const [from, to, share] = lightAt(hour, sunrise, sunset);
	const color = (name: keyof typeof COLORS) =>
		mix(COLORS[name][PHASES.indexOf(from)], COLORS[name][PHASES.indexOf(to)], share);
	const night = (from === "night" ? 1 - share : 0) + (to === "night" ? share : 0);
	const lid = cover === 1 ? 1 : cover * 0.25;
	const greyed = (name: "top" | "middle" | "low") => mix(color(name), color(`${name}-grey`), lid);
	const veiled = (name: keyof typeof COLORS, share: number) =>
		mix(color(name), color("middle-grey"), cover === 1 ? share : 0);
	// The light comes from where the sun or the moon is, and from everywhere under clouds.
	const contrast = cover === 1 ? 0.5 : 1;
	const morning = Math.cos((clamp(way) * Math.PI) / 2) ** 2;

	const style = {
		"--wx-top": greyed("top"),
		"--wx-middle": greyed("middle"),
		"--wx-low": greyed("low"),
		"--wx-snow": veiled("snow", 0.4),
		"--wx-snow-low": veiled("snow-low", 0.5),
		"--wx-shade": color("shade"),
		"--wx-rock": veiled("rock", 0.3),
		"--wx-range": mix(veiled("range", 0.2), color("cloud-deep"), snow * 0.6),
		"--wx-range-shade": veiled("range-shade", 0.2),
		"--wx-plain": mix(veiled("plain", 0.2), color("cloud-deep"), snow * 0.6),
		"--wx-plain-low": mix(color("plain-low"), "#141c33", snow * 0.9),
		"--wx-crest": mix(veiled("crest", 0.4), color("snow"), snow * 0.8),
		"--wx-sun": color("sun"),
		"--wx-figure": color("figure"),
		"--wx-haze": mix(color("haze"), color("low-grey"), lid),
		"--wx-cloud": veiled("cloud", 0.7),
		"--wx-cloud-shade": veiled("cloud-shade", 0.7),
		"--wx-lid-far": mix(color("middle-grey"), color("low-grey"), 0.45),
		"--wx-lid": color("middle-grey"),
		"--wx-lid-near": mix(color("middle-grey"), color("top-grey"), 0.6),
		"--wx-morning": morning * contrast,
		"--wx-afternoon": (1 - morning) * contrast,
		"--wx-night": night,
		"--wx-x": `${112 + 250 * way}px`,
		"--wx-y": `${94 - 81 * Math.sin(Math.PI * way) ** 0.6}px`,
		"--wx-gloom": storm ? 0.42 : rain * 0.2,
		"--wx-fog": fog ? 1 : rain * 0.35 + snow * 0.45
	} as CSSProperties;

	return (
		<div className="wx-scene" aria-hidden="true" style={style}>
			{night > 0 && cover < 1 && (
				<div className="wx-layer wx-stars">
					<Stars />
				</div>
			)}
			{cover < 1 && (
				<div className={isDay ? "wx-orb is-sun" : "wx-orb is-moon"}>
					{!isDay && <Moon south={south} />}
				</div>
			)}
			{cover > 0 && cover < 1 && (
				<div className="wx-layer wx-cumulus">
					<Cumulus />
				</div>
			)}
			{cover === 1 && !fog && (
				<div className="wx-layer wx-deck">
					<Deck />
				</div>
			)}
			{land && (
				<div className="wx-layer wx-far">
					<land.Far />
				</div>
			)}
			{rain + snow > 0 && (
				<div className="wx-layer wx-cumulus is-low">
					<Cumulus />
				</div>
			)}
			{cover >= 0.5 && (
				<div className="wx-layer wx-belt">
					<Belt />
				</div>
			)}
			<div className="wx-haze" />
			{land && (
				<div className="wx-layer wx-mid">
					<land.Mid />
				</div>
			)}
			{fog && (
				<div className="wx-fog">
					<i />
					<i />
				</div>
			)}
			<div className="wx-scrim" />
			{land && (
				<div className="wx-layer wx-near">
					<land.Near />
				</div>
			)}
			<div className="wx-gloom" />
			{storm && (
				<svg className="wx-flash" viewBox="0 0 364 216">
					<path d="M313 30l-9 19 7-1-11 22 5-1-9 18 17-25-6 1 10-17-6 1 9-17z" />
				</svg>
			)}
			{rain > 0 && (
				<div className="wx-rain" style={{ opacity: 0.45 + rain * 0.55 }}>
					<i />
					{rain > 0.5 && <i />}
				</div>
			)}
			{snow > 0 && (
				<div className="wx-snow">
					<i />
					<i />
					{snow > 0.5 && <i />}
				</div>
			)}
		</div>
	);
}
