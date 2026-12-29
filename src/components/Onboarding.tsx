import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type ComponentType,
	type CSSProperties
} from "react";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import {
	AppWindow,
	ArrowLeft,
	GripHorizontal,
	Mouse,
	MousePointerClick,
	MoveVertical,
	Search,
	SlidersHorizontal,
	SquareMenu,
	Undo2,
	VolumeX
} from "lucide-react";
import type { OnboardingSurface } from "../hooks/useOnboardingReveal";
import { t, useTranslation } from "../i18n";
import { useKeyboardLayout } from "../hooks/useKeyboardLayout";
import { findMyCity, useIpCity } from "../hooks/useWeather";
import { LanguageOptions } from "../settings/LanguageOptions";
import { MixerIcon } from "../icons";
import { Motion } from "./Motion";
import {
	ONBOARDING_DEFAULTS,
	onboardingValues,
	RECIPES,
	setChanges,
	setOf,
	TOOL_LEVELS,
	type Recipe,
	type ToolLevel
} from "../onboardingState";
import { saveSettings } from "../saveSettings";
import { claimSearchHotkey } from "../searchHotkey";
import { ModeSegments, Segments } from "../settings/controls";
import { HotkeyPicker } from "../settings/HotkeyPicker";
import { hotkeyLabel } from "../settings/types";
import { hexToHsl } from "../theme";
import type { WidgetConfig } from "./StatusWidgetConfig";
import { padRect, type RegionRect } from "../windowRegion";
import { BloomFlower } from "./BloomFlower";
import { StyleCards } from "./StyleCards";
import "./Onboarding.css";

const STEPS = ["welcome", "island", "dock", "controls", "style", "preferences", "finish"] as const;
type Step = (typeof STEPS)[number];

/** What each step brings out for real, to be seen and tried. */
const SURFACES: Partial<Record<Step, OnboardingSurface>> = {
	island: "island",
	dock: "dock",
	style: "both",
	finish: "both"
};

type Tip = [icon: ComponentType<{ size?: number }>, id: string];

const TIPS: Partial<Record<Step, Tip[]>> = {
	island: [
		[MousePointerClick, "open"],
		[Mouse, "switch"],
		[SlidersHorizontal, "control"]
	],
	dock: [
		[AppWindow, "windows"],
		[GripHorizontal, "order"],
		[SquareMenu, "menu"]
	],
	controls: [
		[MoveVertical, "drag"],
		[VolumeX, "mute"],
		[MixerIcon, "mixer"]
	]
};

const LOOK_KEYS = [
	"bloom-theme-color",
	"bloom-theme-saturation",
	"bloom-theme-brightness",
	// Last: the theme is painted when the mode arrives.
	"bloom-theme-mode"
];

const WIDTH = 560;
const HEIGHT = 424;
/** Low, to leave the real one its room; tall, for what has more to choose from. */
const HEIGHTS: Partial<Record<Step, number>> = {
	island: 360,
	dock: 360,
	style: 566,
	preferences: 470
};
/** Left free beside the card for what the Island and the Dock open. */
const ROOM = 320;
/** Between the card and the edge of the screen, at the least. */
const EDGE = 16;
/** What the tall ones leave for the Island and the Dock, closed. */
const CLOSED = 200;
/** One more row on the card. */
const ROW = 48;
const ARROW_HEIGHT = 88;
const SHADOW = 40;
const EASE_OUT = [0.16, 1, 0.3, 1] as const;

const focusHeading = (heading: HTMLElement | null) => heading?.focus({ preventScroll: true });

/** Draws itself towards the real Island or Dock. Twice: its outline shows on any wallpaper. */
function Arrow({ down }: { down: boolean }) {
	return (
		<svg
			className={`onboarding-arrow${down ? " is-down" : ""}`}
			viewBox="0 0 64 88"
			aria-hidden="true"
		>
			{["is-outline", "is-ink"].map((layer) => (
				<g key={layer} className={layer}>
					<path
						pathLength="1"
						d="M27 82C14 67 10 53 20 45C31 37 43 44 38 53C32 63 17 54 21 38C24 26 32 22 32 7"
					/>
					<path pathLength="1" d="M21 17L32 6L43 17" />
				</g>
			))}
		</svg>
	);
}

/** The city of the weather: Bloom only looks for it when asked. */
function CityRow() {
	const ipCity = useIpCity();
	const [found, setFound] = useState("");
	const city = found || localStorage.getItem("bloom-weather-city") || ipCity;
	const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
	const find = async () => {
		setState("busy");
		const place = await findMyCity().catch(() => null);
		setState(place ? "idle" : "failed");
		if (place) setFound(place.city);
	};
	return (
		<div role="group" aria-label={t("onboarding.preferences.city")}>
			<span role="status">
				<b>{t("onboarding.preferences.city")}</b>
				<small>
					{state === "failed"
						? t("onboarding.preferences.cityFailed")
						: city || t("onboarding.preferences.cityText")}
				</small>
			</span>
			<button
				type="button"
				className="onboarding-find"
				disabled={state === "busy"}
				onClick={() => void find()}
			>
				{t(state === "busy" ? "settings.plus.about.checking" : "settings.plus.weather.find")}
			</button>
		</div>
	);
}

const WIDGETS_KEY = "bloom-status-widgets";

/** For who writes in more than one language: which one, beside the clock. */
function KeyboardRow({
	widgets,
	onChange
}: {
	widgets: string;
	onChange: (widgets: string) => void;
}) {
	const [keyboard] = useKeyboardLayout(true);
	if (!keyboard || keyboard.count < 2) return null;
	const { left, right } = JSON.parse(widgets) as WidgetConfig;
	const on = [...left, ...right].includes("keyboard");
	const without = (side: string[]) => side.filter((id) => id !== "keyboard");
	return (
		<label>
			<span>
				<b>{t("onboarding.preferences.keyboard")}</b>
				<small>{t("onboarding.preferences.keyboardText")}</small>
			</span>
			<input
				type="checkbox"
				role="switch"
				className="onboarding-switch"
				checked={on}
				onChange={() =>
					onChange(
						JSON.stringify({
							left: without(left),
							right: on ? without(right) : [...right, "keyboard"]
						})
					)
				}
			/>
		</label>
	);
}

interface OnboardingProps {
	scale: number;
	/** The very first time: the flower opens in the middle of the screen, and the card around it. */
	intro: boolean;
	onClose: () => Promise<void>;
	/** Where the window draws and takes clicks. */
	onRegion: (rects: RegionRect[]) => void;
	/** Brings the real volume and brightness bars out. */
	onTryHuds: (trying: boolean) => void;
}

/** The welcome of a new installation, and the guide that Settings repeats. */
export function Onboarding(props: OnboardingProps) {
	return (
		<Motion>
			<Welcome {...props} />
		</Motion>
	);
}

function Welcome({ scale, intro, onClose, onRegion, onTryHuds }: OnboardingProps) {
	const { locale } = useTranslation();
	const reduceMotion = useReducedMotion();
	const [index, setIndex] = useState(0);
	const step = STEPS[index];
	const [opening, setOpening] = useState(intro);
	const [closing, setClosing] = useState(false);
	const [values, setValues] = useState(ONBOARDING_DEFAULTS);
	const [recipe, setRecipe] = useState<Recipe | null>(null);
	const [autostart, setAutostart] = useState(false);
	/** Still off at the last step, which then asks. */
	const [askAutostart, setAskAutostart] = useState(false);
	const [windowsColor, setWindowsColor] = useState("#0078d4");
	/** The shortcut of the search was in use: another one took its place, or none could. */
	const [hotkeyNotice, setHotkeyNotice] = useState<"replaced" | "inUse" | null>(null);
	const hotkeyTaken = hotkeyNotice === "inUse";
	const [error, setError] = useState("");
	const [viewport, setViewport] = useState(() => ({ width: innerWidth, height: innerHeight }));

	const load = async () => {
		const settings = await invoke<Record<string, unknown>>("load_settings");
		const now = onboardingValues(settings);
		setValues(now);
		setRecipe(setOf(RECIPES, now));
		// Whoever starts today finds the short Settings; whoever updates, all of it as before.
		if (intro && settings["bloom-settings-advanced"] == null) {
			await saveSettings({ "bloom-settings-advanced": "false" });
		}
	};

	useEffect(() => {
		Promise.all([load(), isEnabled().then(setAutostart)]).catch((reason) =>
			setError(t("onboarding.loadError", { reason: String(reason) }))
		);
		invoke<string>("get_system_accent_color").then(setWindowsColor, () => {});
		const resize = () => setViewport({ width: innerWidth, height: innerHeight });
		window.addEventListener("resize", resize);
		return () => window.removeEventListener("resize", resize);
	}, []);

	useEffect(() => {
		onTryHuds(step === "controls");
		const show = (surface: OnboardingSurface) =>
			void emit("onboarding-surface", surface).catch(console.error);
		show(SURFACES[step] ?? "none");
		return () => {
			onTryHuds(false);
			show("none");
		};
	}, [step]);

	// ── Saving ──
	// Each choice shows at once and is saved behind, in order.
	const saving = useRef(Promise.resolve());
	const enqueue = (job: () => Promise<void>, restore: () => unknown) => {
		setError("");
		saving.current = saving.current.then(job).catch((reason) => {
			setError(t("onboarding.saveError", { reason: String(reason) }));
			restore();
		});
	};

	const save = (changes: Record<string, string>) => {
		setValues((now) => ({ ...now, ...changes }));
		enqueue(
			async () => {
				await saveSettings(changes);
				for (const [key, value] of Object.entries(changes)) localStorage.setItem(key, value);
				if ("bloom-search-enabled" in changes) {
					const chosen = values["bloom-search-hotkey"];
					const hotkey = await claimSearchHotkey(chosen).catch(() => null);
					setHotkeyNotice(!hotkey ? "inUse" : hotkey !== chosen ? "replaced" : null);
					if (hotkey) setValues((now) => ({ ...now, "bloom-search-hotkey": hotkey }));
				}
			},
			() => load().catch(console.error)
		);
	};

	// What the chosen recipe replaced, for another one to put it back.
	const undo = useRef<Record<string, string>>({});
	const pickRecipe = (picked: Recipe | null) => {
		const next = setChanges(picked ? RECIPES[picked] : {}, values, undo.current);
		undo.current = next.undo;
		setRecipe(picked);
		save(next.changes);
	};

	/** A choice of its own stays, whatever recipe is picked later. */
	const choose = (changes: Record<string, string>) => {
		for (const key of Object.keys(changes)) delete undo.current[key];
		save(changes);
	};

	// The tools the user had on, when they were neither of the two levels.
	const ownTools = useRef<Record<string, string> | null>(null);
	const level = setOf(TOOL_LEVELS, values);
	if (!level) {
		ownTools.current = Object.fromEntries(
			Object.keys(TOOL_LEVELS.complete).map((key) => [key, values[key]])
		);
	}
	const pickLevel = (picked: ToolLevel | "mine") => {
		const wanted = picked === "mine" ? ownTools.current! : TOOL_LEVELS[picked];
		save(setChanges(wanted, values, {}).changes);
	};

	const changeHotkey = (hotkey: string) => {
		setValues((now) => ({ ...now, "bloom-search-hotkey": hotkey }));
		enqueue(
			async () => {
				await saveSettings({ "bloom-search-hotkey": hotkey });
				const works = await invoke("apply_search_hotkey").then(
					() => true,
					() => false
				);
				setHotkeyNotice(works ? null : "inUse");
			},
			() => load().catch(console.error)
		);
	};

	const toggleAutostart = () => {
		const wanted = !autostart;
		setAutostart(wanted);
		enqueue(
			async () => {
				if ((await isEnabled()) !== wanted) await (wanted ? enable() : disable());
				await emit("autostart-changed", wanted);
			},
			() => setAutostart(!wanted)
		);
	};

	// ── Looks ──
	// A color of one's own is still on offer after trying another look.
	const ownLook = useRef<Record<string, string> | null>(null);
	const lookMode = values["bloom-theme-mode"];
	if (lookMode === "custom") {
		ownLook.current = Object.fromEntries(LOOK_KEYS.map((key) => [key, values[key]]));
	}
	const windowsHsl = hexToHsl(windowsColor);
	const looks: Record<string, Record<string, string>> = {
		dark: { "bloom-theme-mode": "dark" },
		light: { "bloom-theme-mode": "light" },
		adaptive: {
			"bloom-theme-saturation": String(windowsHsl.s / 100),
			"bloom-theme-brightness": String(windowsHsl.l / 100),
			"bloom-theme-mode": "adaptive"
		},
		...(ownLook.current && { custom: ownLook.current })
	};

	// ── Moving around ──
	const movedAt = useRef(0);
	/** False for the second press of a double click: it was not for the new step. */
	const pressed = () => {
		const again = performance.now() - movedAt.current < 300;
		movedAt.current = performance.now();
		return !again && !closing;
	};
	const close = async () => {
		if (!pressed()) return;
		setClosing(true);
		await Promise.all([saving.current, new Promise((done) => setTimeout(done, 170))]);
		try {
			await onClose();
		} catch (reason) {
			setError(t("onboarding.saveError", { reason: String(reason) }));
			setClosing(false);
		}
	};
	const go = (by: number) => {
		if (!pressed()) return;
		setOpening(false);
		setAskAutostart(!autostart);
		setIndex(index + by);
	};
	const next = () => (step === "finish" ? void close() : go(1));

	// ── Place ──
	const fit = Math.max(
		0.5,
		Math.min(scale, (viewport.width - 40) / WIDTH, (viewport.height - 232) / HEIGHT)
	);
	const width = WIDTH * fit;
	// The tall ones only as far as the screen goes: the rest of the page scrolls.
	const tall = Math.max(HEIGHT, (viewport.height - CLOSED) / fit);
	const asksHotkey = hotkeyNotice !== null && values["bloom-search-enabled"] === "true";
	const wanted = (HEIGHTS[step] ?? HEIGHT) + (step === "style" && asksHotkey ? ROW : 0);
	const height = Math.min(wanted, tall) * fit;
	const x = Math.round((viewport.width - width) / 2);
	const free = viewport.height - height;
	const room = Math.min(ROOM * fit, free - EDGE);
	const y = Math.round(
		step === "island"
			? Math.max(free / 2, room)
			: step === "dock"
				? Math.min(free / 2, free - room)
				: free / 2
	);
	const points = step === "island" || step === "dock";
	useLayoutEffect(() => {
		const arrow = {
			x: x + width / 2 - 60 * fit,
			y: step === "island" ? y - ARROW_HEIGHT * fit : y + height,
			width: 120 * fit,
			height: ARROW_HEIGHT * fit
		};
		onRegion([padRect({ x, y, width, height }, SHADOW), ...(points ? [arrow] : [])]);
	}, [x, y, width, height, step]);

	const finishTips: Tip[] = [
		[Undo2, "quit"],
		...(values["bloom-search-enabled"] === "true"
			? [[Search, hotkeyTaken ? "searchTaken" : "search"] as Tip]
			: []),
		[SlidersHorizontal, "settings"],
		[SquareMenu, "menu"]
	];
	// With the question, there is room for two.
	const tips = step === "finish" ? finishTips.slice(0, askAutostart ? 2 : 3) : TIPS[step];

	return (
		<m.section
			className="onboarding"
			role="dialog"
			aria-labelledby="onboarding-title"
			aria-describedby="onboarding-text"
			style={{ width }}
			initial={false}
			animate={{
				x,
				y,
				height,
				opacity: closing ? 0 : 1,
				scale: closing && !reduceMotion ? 0.97 : 1
			}}
			transition={{ duration: reduceMotion ? 0 : closing ? 0.16 : 0.42, ease: EASE_OUT }}
			onKeyDown={(e) => {
				if (e.key === "Escape") void close();
				else if (
					e.key === "Enter" &&
					!/^(BUTTON|SELECT|OPTION)$/.test((e.target as Element).tagName)
				)
					next();
				else return;
				e.preventDefault();
			}}
		>
			<div className={`onboarding-card${opening ? " is-opening" : ""}`} style={{ zoom: fit }}>
				{points && <Arrow key={step} down={step === "dock"} />}
				<AnimatePresence mode="wait" initial={false}>
					<m.div
						key={step}
						className={`onboarding-page is-${step}`}
						exit={{ opacity: 0, transition: { duration: reduceMotion ? 0 : 0.11 } }}
					>
						{(step === "welcome" || step === "finish") && (
							<div className="onboarding-hero">
								<BloomFlower />
							</div>
						)}
						<h1 id="onboarding-title" ref={focusHeading} tabIndex={-1}>
							{t(`onboarding.${step}.title`)}
						</h1>
						<p id="onboarding-text">{t(`onboarding.${step}.text`)}</p>
						{tips && (
							<ul className="onboarding-tips">
								{tips.map(([Icon, id]) => (
									<li key={id}>
										<span aria-hidden="true">
											<Icon size={16} />
										</span>
										{t(`onboarding.${step}.${id}`, {
											keys: hotkeyLabel(values["bloom-search-hotkey"])
										})}
									</li>
								))}
							</ul>
						)}
						{step === "finish" && askAutostart && (
							<div className="onboarding-ask" role="group" aria-labelledby="onboarding-ask">
								<b id="onboarding-ask">{t("onboarding.finish.autostart")}</b>
								<button
									type="button"
									aria-pressed={autostart}
									onClick={() => {
										if (!autostart) toggleAutostart();
									}}
								>
									{t("onboarding.finish.autostartYes")}
								</button>
								<button
									type="button"
									onClick={() => {
										if (autostart) toggleAutostart();
										setAskAutostart(false);
									}}
								>
									{t("onboarding.finish.autostartNo")}
								</button>
							</div>
						)}
						{step === "welcome" && (
							<select
								className="onboarding-language"
								aria-label={t("settings.general.language")}
								value={locale}
								// The change comes back from the backend, for every window at once.
								onChange={(e) => save({ "bloom-language": e.target.value })}
							>
								<LanguageOptions />
							</select>
						)}
						{step === "style" && (
							<>
								<StyleCards picked={recipe} onPick={pickRecipe} />
								{Object.keys(undo.current).length > 0 && (
									<button
										type="button"
										className="onboarding-undo"
										onClick={() => pickRecipe(null)}
									>
										<Undo2 size={12} aria-hidden="true" />
										{t("onboarding.style.undo")}
									</button>
								)}
								<div className="onboarding-rows">
									<div role="group" aria-label={t("onboarding.style.tools")}>
										<span>
											<b>{t("onboarding.style.tools")}</b>
											<small>{t(`onboarding.style.${level ?? "mine"}Text`)}</small>
										</span>
										<Segments<ToolLevel | "mine">
											value={level ?? "mine"}
											options={(["essential", "complete", "mine"] as const)
												.filter((id) => id !== "mine" || ownTools.current)
												.map((id) => ({ value: id, label: t(`onboarding.style.${id}`) }))}
											onChange={pickLevel}
										/>
									</div>
									{asksHotkey && (
										<div role="group" aria-label={t("settings.plus.search.hotkey")}>
											<span role="status">
												<b>{t("settings.plus.search.hotkey")}</b>
												<small>{t(`settings.plus.search.${hotkeyNotice}`)}</small>
											</span>
											<HotkeyPicker
												value={values["bloom-search-hotkey"]}
												invalid={hotkeyTaken}
												onChange={changeHotkey}
											/>
										</div>
									)}
								</div>
							</>
						)}
						{step === "preferences" && (
							<div className="onboarding-rows">
								{(["island", "dock"] as const).map((surface) => {
									const key = surface === "island" ? "bloom-notch-mode" : "bloom-dock-mode";
									const name = t(
										surface === "island" ? "settings.tabs.notch" : "settings.tabs.dock"
									);
									return (
										<div key={surface} role="group" aria-label={name}>
											<span>
												<b>{name}</b>
												<small>{t(`onboarding.preferences.modes.${values[key]}`)}</small>
											</span>
											<ModeSegments
												value={values[key]}
												onChange={(mode) => choose({ [key]: mode })}
											/>
										</div>
									);
								})}
								<div role="radiogroup" aria-label={t("settings.tabs.appearance")}>
									<span>
										<b>{t("settings.tabs.appearance")}</b>
										<small>{t(`settings.plus.look.modes.${lookMode}`)}</small>
									</span>
									{Object.entries(looks).map(([mode, changes]) => (
										<input
											key={mode}
											type="radio"
											name="bloom-look"
											className={`onboarding-look is-${mode}`}
											style={
												{
													"--look": mode === "custom" ? changes["bloom-theme-color"] : windowsColor
												} as CSSProperties
											}
											aria-label={t(`settings.plus.look.modes.${mode}`)}
											title={t(`settings.plus.look.modes.${mode}`)}
											checked={mode === lookMode}
											onChange={() => choose(changes)}
										/>
									))}
								</div>
								<label>
									<span>
										<b>{t("settings.general.launchAtLogin")}</b>
										<small>{t("settings.general.launchAtLoginDesc")}</small>
									</span>
									<input
										type="checkbox"
										role="switch"
										className="onboarding-switch"
										checked={autostart}
										onChange={toggleAutostart}
									/>
								</label>
								<CityRow />
								<KeyboardRow
									widgets={values[WIDGETS_KEY]}
									onChange={(widgets) => choose({ [WIDGETS_KEY]: widgets })}
								/>
							</div>
						)}
					</m.div>
				</AnimatePresence>
				{error && (
					<p className="onboarding-error" role="alert">
						{error}
					</p>
				)}
				<footer className="onboarding-footer">
					<span
						className="onboarding-dots"
						role="img"
						aria-label={t("onboarding.progress", { step: index + 1, total: STEPS.length })}
					>
						{STEPS.map((id, i) => (
							<i key={id} className={i === index ? "is-current" : undefined} />
						))}
					</span>
					{index > 0 && (
						<button
							type="button"
							className="onboarding-back"
							aria-label={t("onboarding.back")}
							onClick={() => go(-1)}
						>
							<ArrowLeft size={16} />
						</button>
					)}
					{step !== "finish" && (
						<button type="button" className="onboarding-skip" onClick={() => void close()}>
							{t("onboarding.skip")}
						</button>
					)}
					<button type="button" className="onboarding-primary" onClick={next}>
						{t(
							step === "welcome"
								? "onboarding.welcome.start"
								: step === "finish"
									? "onboarding.finish.done"
									: "onboarding.next"
						)}
					</button>
				</footer>
			</div>
		</m.section>
	);
}
