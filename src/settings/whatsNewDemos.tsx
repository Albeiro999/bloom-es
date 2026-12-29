import {
	Bell,
	Camera,
	Check,
	Copy,
	Focus,
	Leaf,
	Lock,
	Mic,
	Moon,
	MousePointer2,
	Search,
	Settings,
	Sun,
	Timer,
	Volume2
} from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import {
	lazy,
	Suspense,
	useEffect,
	useState,
	type CSSProperties,
	type PointerEvent,
	type ReactNode
} from "react";
import { PETAL_COLORS, useFlowers } from "../bloomIcons/flowers";
import { bloomLook, bloomLookOf, type BloomLook } from "../bloomIcons/match";
import { BloomBadge } from "../components/BloomBadge";
import { DayCard } from "../components/DayCard";
import { partOfDay } from "../dayGreeting";
import type { AppInfo } from "../dockApps";
import { lensScale } from "../dockLens";
import { getFormatLocale, t } from "../i18n";
import { ThemeScene } from "./ThemeScene";
import { paintOf, THEMES } from "./themes";
import { hotkeyLabel } from "./types";
import type { useSettings } from "./useSettings";

const WeatherScene = lazy(() =>
	import("../components/WeatherScene").then((module) => ({ default: module.WeatherScene }))
);

/** What Novedades shows moving about each new thing. */
export interface DemoProps {
	/** It is in sight: only then it moves. */
	live: boolean;
	settings: Pick<
		ReturnType<typeof useSettings>,
		| "dockIconStyle"
		| "dockIconTone"
		| "searchHotkey"
		| "timeFormat24h"
		| "weatherEnabled"
		| "notchWeatherEnabled"
	>;
}

const css = (vars: Record<string, string | number>) => vars as CSSProperties;
const stillMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Goes through steps that last `times`, around and around while it is in sight.
 * Without motion it stays on the last one, the one that shows it all. */
function useSteps(live: boolean, times: readonly number[]): number {
	const [step, setStep] = useState(() => (stillMotion() ? times.length - 1 : 0));
	useEffect(() => {
		if (!live || stillMotion()) return;
		const timer = setTimeout(() => setStep((step + 1) % times.length), times[step]);
		return () => clearTimeout(timer);
	}, [live, step]);
	return step;
}

const KEY_MS = 70;

/** A text as if someone was typing it. */
function Typed({ text, live }: { text: string; live: boolean }) {
	const [length, setLength] = useState(() => (stillMotion() ? text.length : 0));
	const done = length === text.length;
	useEffect(() => {
		if (!live || done) return;
		const timer = setTimeout(() => setLength(length + 1), length === 0 ? 350 : KEY_MS);
		return () => clearTimeout(timer);
	}, [live, length, done]);
	return (
		<span className={done ? "demo-typed is-done" : "demo-typed"}>{text.slice(0, length)}</span>
	);
}

/** How long a text takes to be typed and read. */
const typing = (text: string, rest: number) => 350 + text.length * KEY_MS + rest;

function Island({ className = "", children }: { className?: string; children: ReactNode }) {
	return <div className={`demo-island ${className}`}>{children}</div>;
}

/* ── Bloom icons: the user's own programs, before and after ── */

const STAND_INS = ["chrome", "whatsapp", "spotify", "word", "photoshop", "steam", "discord"];

interface Program {
	key: string;
	look: BloomLook;
	icon: string | null;
}

/** The programs pinned to the Dock, with others of the catalog when they are few. */
function usePrograms(): Program[] {
	const flowers = useFlowers();
	const [apps, setApps] = useState<AppInfo[]>([]);
	useEffect(() => {
		let gone = false;
		void (async () => {
			const pinned = await invoke<AppInfo[]>("load_pinned_apps").catch(() => []);
			const shown = pinned.filter(({ path }) => !/bloom/i.test(path)).slice(0, 8);
			const icons = await Promise.all(
				shown.map(
					(app) =>
						app.icon || invoke<string | null>("get_app_icon", { path: app.path }).catch(() => null)
				)
			);
			if (!gone) setApps(shown.map((app, i) => ({ ...app, icon: icons[i] })));
		})();
		return () => {
			gone = true;
		};
	}, []);
	const own = apps.map((app) => ({
		key: app.path,
		look: bloomLook(app.name, app.executable ?? app.path, flowers),
		icon: app.icon
	}));
	const known = own.map(({ look }) => look.app?.id);
	const others = STAND_INS.filter((id) => !known.includes(id)).map((id) => ({
		key: id,
		look: bloomLookOf(id),
		icon: null
	}));
	return [...own, ...others.slice(0, Math.max(0, 7 - own.length))];
}

export function IconsDemo({ live, settings }: DemoProps) {
	const programs = usePrograms();
	const step = useSteps(live, [1500, 4200]);
	const bloomed = settings.dockIconStyle === "bloom" || step === 1;
	return (
		<div
			className={`demo-dock${bloomed ? " is-bloomed" : ""}`}
			style={css({ "--count": programs.length })}
		>
			{programs.map(({ key, look, icon }, i) => (
				<span key={key} className="demo-program" style={css({ "--i": i })}>
					{icon && <img src={icon} alt="" />}
					<span className={icon ? "demo-flower" : undefined}>
						<BloomBadge look={look} icon={icon} tone={settings.dockIconTone} />
					</span>
				</span>
			))}
		</div>
	);
}

/* ── Change its flower ── */

const COLORS = Object.keys(PETAL_COLORS).slice(0, 9);
const FLOWERS: [symbol: string, color: string][] = [
	["whatsapp", "green"],
	["whatsapp", "pink"],
	["telegram", "pink"],
	["telegram", "violet"],
	["messenger", "sky"],
	["whatsapp", "orange"]
];

export function FlowerDemo({ live }: DemoProps) {
	const step = useSteps(
		live,
		FLOWERS.map(() => 1500)
	);
	const [, color] = FLOWERS[step];
	return (
		<>
			<div className="demo-big-flower">
				{FLOWERS.map(([symbol, color], i) => (
					<span key={i} className={i === step ? "is-on" : undefined}>
						<BloomBadge look={bloomLook("·", null, { "": { symbol, color } })} />
					</span>
				))}
			</div>
			<div className="demo-colors">
				<i style={{ transform: `translateX(${COLORS.indexOf(color) * 20}px)` }} />
				{COLORS.map((name) => (
					<span
						key={name}
						style={{ background: `linear-gradient(135deg, ${PETAL_COLORS[name].colors})` }}
					/>
				))}
			</div>
		</>
	);
}

/* ── Themes ── */

export function ThemesDemo({ live }: DemoProps) {
	const places = THEMES.slice(1);
	const step = useSteps(
		live,
		places.map(() => 2600)
	);
	return places.map((theme, i) => {
		const { glass, ink, accent } = paintOf(theme);
		return (
			<div
				key={theme.id}
				className={`demo-place${i === step ? " is-on" : ""}`}
				style={css({ "--glass": glass, "--ink": ink, "--accent": accent })}
			>
				<ThemeScene id={theme.id} />
			</div>
		);
	});
}

/* ── Search ── */

export function SearchDemo({ live, settings }: DemoProps) {
	const row = (id: string, name: string, kind: string) => (
		<div className="demo-row" key={id}>
			<BloomBadge look={bloomLookOf(id)} />
			<b>{name}</b>
			<small>{kind}</small>
		</div>
	);
	const program = t("settings.news.demo.program");
	const searches: [string, ReactNode][] = [
		[
			"cal",
			[
				row("calc", t("settings.news.demo.calculator"), program),
				row("calendar", t("settings.news.demo.calendar"), program)
			]
		],
		[
			t("settings.news.demo.searchTimer"),
			<div className="demo-row" key="timer">
				<Timer size={22} strokeWidth={1.75} />
				<b>{t("settings.news.demo.timer")}</b>
				<small>{t("settings.news.demo.start")}</small>
			</div>
		],
		[t("settings.news.demo.searchSum"), <div className="demo-answer">30</div>]
	];
	const step = useSteps(
		live,
		searches.map(([text]) => typing(text, 1900))
	);
	const [text, found] = searches[step];
	return (
		<>
			<div className="demo-keys" key={`keys-${step}`}>
				{hotkeyLabel(settings.searchHotkey)
					.split(" + ")
					.map((key) => (
						<kbd key={key}>{key}</kbd>
					))}
			</div>
			<Island className="is-search">
				<div
					key={step}
					className="demo-search"
					style={css({ "--after": `${typing(text, -120)}ms` })}
				>
					<div className="demo-field">
						<Search size={16} strokeWidth={2} />
						<Typed text={text} live={live} />
					</div>
					<div className="demo-found">{found}</div>
				</div>
			</Island>
		</>
	);
}

/* ── Reminders ── */

export function RemindersDemo({ live, settings }: DemoProps) {
	const text = t("settings.news.demo.reminder");
	const step = useSteps(live, [typing(text, 1500), 3200]);
	const time = new Date(2026, 0, 1, 18).toLocaleTimeString(getFormatLocale(), {
		hour: "numeric",
		minute: "2-digit",
		hour12: !settings.timeFormat24h
	});
	return step === 0 ? (
		<Island key="ask" className="is-ask">
			<div className="demo-field is-small">
				<Typed text={text} live={live} />
			</div>
			<span className="demo-chip" style={css({ "--after": `${typing(text, -500)}ms` })}>
				<Bell size={11} strokeWidth={2.25} />
				{t("settings.news.demo.tomorrow", { time })}
			</span>
		</Island>
	) : (
		<Island key="due" className="is-due">
			<span className="demo-bell">
				<Bell size={17} strokeWidth={2} />
			</span>
			<span className="demo-due">
				<b>{t("settings.news.demo.reminderText")}</b>
				<small>{time}</small>
			</span>
			<span className="demo-done">{t("settings.news.demo.done")}</span>
		</Island>
	);
}

/* ── Good morning: the card of the Island, at this hour ── */

export function GreetingDemo({ live, settings }: DemoProps) {
	const [now] = useState(() => new Date());
	// The sun comes up once, when it is seen.
	const [awake, setAwake] = useState(stillMotion);
	useEffect(() => {
		if (live) setAwake(true);
	}, [live]);
	return (
		<div className={`demo-horizon is-${partOfDay(now)}`}>
			{awake && (
				<>
					<i />
					<Island className="is-day">
						<div inert>
							<DayCard
								weather={settings.weatherEnabled || settings.notchWeatherEnabled}
								clock24h={settings.timeFormat24h}
								reminders={[
									{
										id: "demo",
										text: t("settings.news.demo.reminderText"),
										at: new Date(now).setHours(now.getHours() + 2, 0, 0, 0)
									}
								]}
								onClose={() => {}}
							/>
						</div>
					</Island>
				</>
			)}
		</div>
	);
}

/* ── Screenshots ── */

function Sheet({ lit }: { lit?: boolean }) {
	return (
		<span className={lit ? "demo-sheet is-lit" : "demo-sheet"}>
			<b>{t("settings.news.demo.sheetTitle")}</b>
			<span>{t("settings.news.demo.sheetText")}</span>
			<i />
			<i />
		</span>
	);
}

export function CapturesDemo({ live }: DemoProps) {
	const step = useSteps(live, [1700, 1300, 2300]);
	return (
		<>
			<div className="demo-page">
				<Sheet />
				{step === 0 && <span className="demo-marquee" />}
			</div>
			{step > 0 && (
				<Island className="is-capture">
					<Sheet lit={step === 2} />
					<span className={step === 2 ? "demo-copy is-done" : "demo-copy"}>
						{step === 2 ? (
							<Check size={13} strokeWidth={2.5} />
						) : (
							<Copy size={13} strokeWidth={2} />
						)}
						{step === 2 ? t("settings.news.demo.copied") : t("settings.news.demo.copyText")}
					</span>
				</Island>
			)}
		</>
	);
}

/* ── Weather: the day passes once by itself, and then under the pointer ── */

const DAWN = 5.6;
const REST = 18.35;
const DAY_MS = 4200;

export function WeatherDemo({ live }: DemoProps) {
	const [hour, setHour] = useState(REST);
	const [played, setPlayed] = useState(stillMotion);
	useEffect(() => {
		if (!live || played) return;
		let frame = 0;
		let drawn = 0;
		const start = performance.now();
		const pass = (now: number) => {
			const share = Math.min(1, (now - start) / DAY_MS);
			// The whole sky is painted again each time: half of the frames are plenty.
			if (now - drawn > 30 || share === 1) {
				drawn = now;
				// It slows down on its way to dusk.
				setHour(DAWN + (REST - DAWN) * (1 - (1 - share) ** 2));
			}
			if (share < 1) frame = requestAnimationFrame(pass);
			else setPlayed(true);
		};
		frame = requestAnimationFrame(pass);
		return () => cancelAnimationFrame(frame);
	}, [live, played]);
	const follow = (e: PointerEvent<HTMLElement>) => {
		const { left, width } = e.currentTarget.getBoundingClientRect();
		setPlayed(true);
		setHour(DAWN - 1 + ((e.clientX - left) / width) * 16.4);
	};
	return (
		<div className="demo-weather" onPointerMove={follow}>
			<div className="demo-andes">
				<Suspense>
					<WeatherScene code={1} hour={hour} sunrise={6} sunset={18.8} south />
				</Suspense>
			</div>
			<span className="demo-degrees">14°</span>
			<span className="demo-city">{t("settings.news.demo.city")}</span>
		</div>
	);
}

/* ── Lyrics ── */

export function LyricsDemo({ live }: DemoProps) {
	const lines = [1, 2, 3, 4].map((line) => t(`settings.news.demo.lyric${line}`));
	const step = useSteps(live, [2100, 2100, 2100, 2400]);
	return (
		<Island className="is-lyrics">
			<span className="demo-cover">
				<i />
				<i />
				<i />
			</span>
			<div className="demo-lines">
				<div style={{ transform: `translateY(${-step * 24}px)` }}>
					{lines.map((line, i) => (
						<p key={i} className={i === step ? "is-on" : undefined}>
							{line}
						</p>
					))}
				</div>
			</div>
		</Island>
	);
}

/* ── Magnifier: it goes by itself until the pointer takes it ── */

const LENS = ["explorer", "chrome", "spotify", "photos", "steam"];

export function LensDemo() {
	const [pointer, setPointer] = useState<number | null>(null);
	const follow = (e: PointerEvent<HTMLElement>) => {
		const { left, width } = e.currentTarget.getBoundingClientRect();
		setPointer(((e.clientX - left) / width) * 248 - 124);
	};
	return (
		<div
			className={pointer === null ? "demo-lens is-alone" : "demo-lens"}
			onPointerMove={follow}
			onPointerLeave={() => setPointer(null)}
		>
			<div className="demo-dock">
				{LENS.map((id, i) => {
					const x = (i - (LENS.length - 1) / 2) * 40;
					return (
						<span
							key={id}
							className="demo-lens-icon"
							style={css({
								"--i": i,
								scale:
									pointer === null
										? ""
										: (1 + (lensScale((pointer - x) * 1.4) - 1) * 1.5).toFixed(3)
							})}
						>
							<BloomBadge look={bloomLookOf(id)} />
						</span>
					);
				})}
			</div>
			<span className="demo-pointer">
				<MousePointer2 size={18} strokeWidth={1.5} />
			</span>
		</div>
	);
}

/* ── Control center ── */

const BUTTONS = [Moon, Leaf, Camera, Lock, Settings];

export function ControlDemo({ live }: DemoProps) {
	const step = useSteps(live, [1500, 1500, 1500]);
	const bars: [typeof Sun, number][] = [
		[Volume2, [0.35, 0.72, 0.72][step]],
		[Sun, [0.85, 0.85, 0.5][step]]
	];
	return (
		<Island className="is-control">
			<div className="demo-bars">
				{bars.map(([Icon, level], i) => (
					<span key={i}>
						<i style={{ transform: `scaleX(${level})` }} />
						<Icon size={16} strokeWidth={2} />
					</span>
				))}
			</div>
			<div className="demo-buttons">
				{BUTTONS.map((Icon, i) => (
					<span key={i} className={i === step ? "is-on" : undefined}>
						<Icon size={14} strokeWidth={2} />
					</span>
				))}
			</div>
		</Island>
	);
}

/* ── Privacy dot ── */

export function PrivacyDemo({ live, settings }: DemoProps) {
	const step = useSteps(live, [1300, 2600, 2600]);
	const time = new Date(2026, 0, 1, 10, 24).toLocaleTimeString(getFormatLocale(), {
		hour: "numeric",
		minute: "2-digit",
		hour12: !settings.timeFormat24h
	});
	const Icon = step === 2 ? Camera : Mic;
	return (
		<>
			<Island className={`is-pill${step ? " is-using" : ""}${step === 2 ? " is-camera" : ""}`}>
				<Focus size={15} strokeWidth={2} />
				<b>{time}</b>
				<i />
			</Island>
			{step > 0 && (
				<span key={step} className={`demo-use${step === 2 ? " is-camera" : ""}`}>
					<Icon size={13} strokeWidth={2.25} />
					{step === 2 ? t("settings.news.demo.camera") : t("settings.news.demo.microphone")}
				</span>
			)}
		</>
	);
}
