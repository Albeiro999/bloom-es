import { invoke } from "@tauri-apps/api/core";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import {
	Bell,
	Bluetooth,
	Check,
	ChevronLeft,
	ChevronRight,
	Coffee,
	Contrast,
	Crop,
	EthernetPort,
	Headphones,
	LayoutGrid,
	Leaf,
	Lock,
	Mic,
	MicOff,
	Monitor,
	Moon,
	PanelBottom,
	PanelTop,
	Pipette,
	Power,
	RotateCw,
	Settings,
	Signal,
	Speaker,
	Sun,
	SunDim,
	SunMedium,
	SunMoon,
	Sunset,
	Volume,
	Volume1,
	Volume2,
	VolumeX,
	Wifi,
	WifiOff,
	type LucideIcon
} from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { hexToHsl, hexToRgb, rgbToLinear, rgbToOklch } from "../colorEngine";
import { useFlag } from "../hooks/useFlag";
import type { NetworkStatus } from "../hooks/useNetworkStatus";
import { useSettingsSync } from "../hooks/useSettingsSync";
import { setSettingValue, useSettingValue } from "../hooks/useSettingStore";
import { useTrailingThrottle } from "../hooks/useTrailingThrottle";
import { wheelSteps } from "../hudSide";
import { flow, t, tCount, useTranslation } from "../i18n";
import { startScreenshot } from "../screenshot";
import { parseNames } from "../settings/lists";
import {
	CONTROL_BUTTON_IDS,
	DEFAULT_CONTROL_BUTTONS,
	MAX_CONTROL_BUTTONS
} from "../settings/types";
import { CLOSES_ALL } from "../search/sources";
import "./ControlCenter.css";

export type DisplayMode = "fixed" | "smart" | "peek";
const MODES: readonly DisplayMode[] = ["fixed", "smart", "peek"];

type ButtonId = (typeof CONTROL_BUTTON_IDS)[number];

export interface ControlCenterProps {
	/** Null until the first reading. */
	wifi: { enabled: boolean; connected: boolean; ssid: string | null } | null;
	/** What the PC is connected through. Null while it is not known. */
	network: NetworkStatus | null;
	bluetooth: { enabled: boolean; connectedNames: string[] };
	dockMode: string;
	notchMode: string;
	focusMode: boolean;
	batterySaver: boolean;
	/** 0 to 1, already 0 while muted. */
	volume: number;
	/** Muted, with a level to go back to. */
	muted: boolean;
	/** 0 to 100. */
	brightness: number;
	onVolume: (level: number) => void;
	onToggleMute: () => void;
	onBrightness: (level: number) => void;
	onToggleBrightness: () => void;
	onToggleWifi: () => void;
	onOpenWifi: () => void;
	onToggleBluetooth: () => void;
	onOpenBluetooth: () => void;
	onDockMode: (mode: DisplayMode) => void;
	onNotchMode: (mode: DisplayMode) => void;
	onToggleFocus: () => void;
	/** Folds the notch. */
	onClose: () => void;
	/** Keeps the notch open while the eyedropper is dragged outside it. */
	onPinChange?: (pinned: boolean) => void;
}

interface QuickState {
	mic_muted: boolean | null;
	keep_awake: boolean;
	dark_mode: boolean;
	/** Null when Windows doesn't let it be controlled: the button is not there. */
	night_light: boolean | null;
}

interface AudioOutput {
	id: string;
	name: string;
	is_default: boolean;
	kind?: "headphones" | "speaker" | "hdmi" | "handsfree" | "other";
}

interface AudioInput extends AudioOutput {
	/** 0 to 1. */
	volume: number;
	muted: boolean;
}

interface AudioMeter {
	pid: number;
	exe: string;
	muted: boolean;
}

interface Monitor {
	id: string;
	name: string;
	brightness: number;
	supports_ddc: boolean;
	supports_contrast: boolean;
	supports_input: boolean;
	input_source?: number;
	/** Not in the backend's answer: only what was set here. */
	contrast?: number;
}

export interface BrightnessCapabilities {
	has_internal: boolean;
	monitors: Monitor[];
}

/** Only once Windows has answered that there is nothing to change. */
export const hidesBrightness = (caps: BrightnessCapabilities | null) =>
	!!caps && !caps.has_internal && !caps.monitors.some((monitor) => monitor.supports_ddc);

/** One entry per program, whatever the number of its processes. */
export function groupPrograms(meters: AudioMeter[]) {
	const programs = new Map<string, { name: string; pids: number[]; muted: boolean }>();
	for (const { pid, exe, muted } of meters) {
		const name = (exe.split(/[\\/]/).pop() ?? "").replace(/\.exe$/i, "");
		if (!name) continue;
		const known = programs.get(exe.toLowerCase());
		if (known) {
			known.pids.push(pid);
			known.muted &&= muted;
		} else programs.set(exe.toLowerCase(), { name, pids: [pid], muted });
	}
	return [...programs.values()];
}

const MAX_COLORS = 10;
const HISTORY_KEY = "island-color-history";

export function pushColor(list: string[], hex: string): string[] {
	const color = hex.toLowerCase();
	return [color, ...list.filter((other) => other !== color)].slice(0, MAX_COLORS);
}

export function parseColors(raw: string | null): string[] {
	try {
		const list: unknown = JSON.parse(raw ?? "[]");
		if (!Array.isArray(list)) return [];
		const colors = list.filter(
			(color): color is string => typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)
		);
		return [...new Set(colors.map((color) => color.toLowerCase()))].slice(0, MAX_COLORS);
	} catch {
		return [];
	}
}

export function colorFormats(hex: string) {
	const rgb = hexToRgb(hex);
	const { h, s, l } = hexToHsl(hex);
	const [L, C, hue] = rgbToOklch(rgb);
	// A gray has no hue: what comes out is rounding noise.
	const gray = C < 0.0005;
	return {
		hex: hex.toLowerCase(),
		rgb: `rgb(${rgb.map((channel) => Math.round(channel * 255)).join(", ")})`,
		hsl: `hsl(${h}, ${s}%, ${l}%)`,
		oklch: `oklch(${(L * 100).toFixed(1)}% ${gray ? 0 : C.toFixed(3)} ${gray ? 0 : hue.toFixed(1)})`
	};
}

/** WCAG 2 contrast ratio, from 1 to 21. */
export function wcagContrast(a: string, b: string): number {
	const luminance = (hex: string) => {
		const [r, g, blue] = rgbToLinear(hexToRgb(hex));
		return 0.2126 * r + 0.7152 * g + 0.0722 * blue;
	};
	const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
	return (high + 0.05) / (low + 0.05);
}

export const wcagLevel = (ratio: number) => (ratio >= 7 ? "AAA" : ratio >= 4.5 ? "AA" : null);

function parseButtons(value: string): ButtonId[] {
	const ids = [...new Set(value.split(",").map((id) => id.trim()))];
	return ids
		.filter((id): id is ButtonId => (CONTROL_BUTTON_IDS as readonly string[]).includes(id))
		.slice(0, MAX_CONTROL_BUTTONS);
}

const run = (command: string, args?: Record<string, unknown>) =>
	invoke(command, args).catch((e) => console.error(`${command} failed:`, e));

/** The level under the pointer: it fills from where reading starts (`way`, see flow). */
export function levelAt(x: number, left: number, width: number, way: 1 | -1): number {
	const from = way === 1 ? x - left : left + width - x;
	return Math.min(100, Math.max(0, (from / width) * 100));
}

/** A thick bar to drag, turn the wheel over or move with the arrow keys. Its icon mutes. */
function LevelBar({
	icon: Icon,
	label,
	percent,
	muted = false,
	toggleLabel,
	onPercent,
	onToggle,
	more,
	wheel = true
}: {
	icon: LucideIcon;
	label: string;
	percent: number;
	/** It reads 0 and has a level to go back to. */
	muted?: boolean;
	toggleLabel?: string;
	onPercent: (percent: number) => void;
	/** Without it the icon is only a picture. */
	onToggle?: () => void;
	/** Off in a list, where the wheel scrolls. */
	wheel?: boolean;
	/** A chevron at the end, to choose something else about it. */
	more?: { label: string; onOpen: () => void };
}) {
	const track = useRef<HTMLDivElement>(null);
	const wheelRest = useRef(0);
	const set = (value: number) => {
		const next = Math.min(100, Math.max(0, Math.round(value)));
		// Muted it reads 0: going down from there would lose the level it had.
		if (next || percent) onPercent(next);
	};
	const move = (by: number) => (muted && by > 0 && onToggle ? onToggle() : set(percent + by));
	const follow = (e: PointerEvent) => {
		const box = track.current?.getBoundingClientRect();
		if (box?.width) set(levelAt(e.clientX, box.left, box.width, flow()));
	};
	const onKeyDown = (e: KeyboardEvent) => {
		const step = {
			ArrowRight: 2 * flow(),
			ArrowUp: 2,
			ArrowLeft: -2 * flow(),
			ArrowDown: -2,
			PageUp: 10,
			PageDown: -10
		}[e.key];
		if (step) move(step);
		else if (e.key === "Home") set(0);
		else if (e.key === "End") set(100);
		else return;
		e.preventDefault();
	};
	const face = (
		<>
			<Icon size={16} strokeWidth={2.2} />
			<span>{percent}%</span>
			{more && <ChevronRight size={15} strokeWidth={2.2} className="dir-flip" />}
		</>
	);
	return (
		<div
			className="cc-bar"
			onWheel={(e) => {
				if (!wheel) return;
				e.stopPropagation();
				const [steps, rest] = wheelSteps(wheelRest.current, e.deltaY);
				wheelRest.current = rest;
				if (steps) move(steps * 2);
			}}
		>
			<div
				ref={track}
				className="cc-bar-track"
				role="slider"
				tabIndex={0}
				aria-label={label}
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={percent}
				aria-valuetext={`${percent}%`}
				onPointerDown={(e) => {
					if (e.button !== 0) return;
					e.currentTarget.setPointerCapture(e.pointerId);
					follow(e);
				}}
				onPointerMove={(e) => {
					if (e.currentTarget.hasPointerCapture(e.pointerId)) follow(e);
				}}
				onKeyDown={onKeyDown}
			>
				<div className="cc-bar-face">{face}</div>
				{/* The same face in the opposite colour, cut where the level is. */}
				<div
					className="cc-bar-face is-filled"
					aria-hidden="true"
					style={{ transform: `translateX(${(percent - 100) * flow()}%)` }}
				>
					<div className="cc-bar-face" style={{ transform: `translateX(${(100 - percent) * flow()}%)` }}>
						{face}
					</div>
				</div>
			</div>
			{onToggle && (
				<button
					type="button"
					className="cc-bar-mute"
					aria-label={toggleLabel}
					aria-pressed={percent === 0}
					title={toggleLabel}
					onClick={onToggle}
				/>
			)}
			{more && (
				<button
					type="button"
					className="cc-bar-more"
					aria-label={more.label}
					title={more.label}
					onClick={more.onOpen}
				/>
			)}
		</div>
	);
}

function NetworkCard({
	icon: Icon,
	name,
	status,
	on,
	pressable = true,
	hint,
	openLabel,
	onToggle,
	onOpen
}: {
	icon: LucideIcon;
	name: string;
	status: string;
	on: boolean;
	/** Whether a click turns it on or off. */
	pressable?: boolean;
	hint: string;
	openLabel: string;
	onToggle: () => void;
	onOpen: () => void;
}) {
	return (
		<div
			className={`cc-card${on ? " is-on" : ""}`}
			onContextMenu={(e) => {
				e.preventDefault();
				e.stopPropagation();
				onOpen();
			}}
		>
			<button
				type="button"
				className="cc-card-toggle"
				aria-pressed={pressable ? on : undefined}
				title={hint}
				onClick={onToggle}
			>
				<Icon size={17} strokeWidth={2.2} />
				<span className="cc-card-text">
					<span className="cc-card-name">{name}</span>
					<span className="cc-card-status">{status}</span>
				</span>
			</button>
			<button
				type="button"
				className="cc-card-open"
				aria-label={openLabel}
				title={openLabel}
				onClick={onOpen}
			>
				<ChevronRight size={15} strokeWidth={2.2} className="dir-flip" />
			</button>
		</div>
	);
}

/** Always on screen, on when the pointer reaches the edge or shows only by itself: the three ways the Dock and the Island can be. */
function ModePicker({
	icon: Icon,
	label,
	value,
	onChange
}: {
	icon: LucideIcon;
	label: string;
	value: string;
	onChange: (mode: DisplayMode) => void;
}) {
	const group = useRef<HTMLDivElement>(null);
	const current = Math.max(0, MODES.indexOf(value as DisplayMode));
	const onKeyDown = (e: KeyboardEvent) => {
		const step = { ArrowRight: flow(), ArrowDown: 1, ArrowLeft: -flow(), ArrowUp: -1 }[e.key];
		if (!step) return;
		e.preventDefault();
		const next = (current + step + MODES.length) % MODES.length;
		onChange(MODES[next]);
		group.current?.querySelectorAll("button")[next]?.focus();
	};
	return (
		<div className="cc-mode">
			<span className="cc-mode-label" title={label}>
				<Icon size={14} strokeWidth={2.2} />
				<span>{label}</span>
			</span>
			<div
				ref={group}
				className="cc-segments"
				role="radiogroup"
				aria-label={label}
				onKeyDown={onKeyDown}
			>
				<span
					className="cc-segment-thumb"
					style={{ transform: `translateX(${current * 100 * flow()}%)` }}
				/>
				{MODES.map((mode, i) => {
					const name =
						mode === "peek" ? t("notch.commandCenter.hidden") : t(`common.behavior.${mode}`);
					return (
						<button
							key={mode}
							type="button"
							role="radio"
							aria-checked={i === current}
							tabIndex={i === current ? 0 : -1}
							title={name}
							onClick={() => onChange(mode)}
						>
							{name}
						</button>
					);
				})}
			</div>
		</div>
	);
}

/** The default microphone's level, and the others there are. Windows' call to
    choose one only takes outputs, so they are not buttons. */
function Microphones() {
	const [inputs, setInputs] = useState<AudioInput[]>([]);
	useEffect(() => {
		invoke<AudioInput[]>("list_audio_inputs")
			.then(setInputs)
			.catch((e) => console.error("list_audio_inputs failed:", e));
	}, []);
	const send = useTrailingThrottle((volume: number) => void run("set_mic_volume", { volume }), 120);
	const mic = inputs.find((input) => input.is_default);
	if (!mic) return null;
	const patch = (change: Partial<AudioInput>) =>
		setInputs((all) => all.map((input) => (input.id === mic.id ? { ...input, ...change } : input)));
	const mute = (muted: boolean) => {
		patch({ muted });
		void run("set_mic_muted", { muted });
	};
	return (
		<>
			<h4 className="cc-section">{t("notch.commandCenter.mic")}</h4>
			<LevelBar
				icon={mic.muted ? MicOff : Mic}
				label={t("wire3c.controls.micVolume")}
				percent={mic.muted ? 0 : Math.round(mic.volume * 100)}
				muted={mic.muted}
				toggleLabel={t(mic.muted ? "overlay.volume.unmute" : "overlay.volume.mute")}
				wheel={false}
				onPercent={(percent) => {
					if (mic.muted && percent) mute(false);
					patch({ volume: percent / 100 });
					send(percent / 100);
				}}
				onToggle={() => mute(!mic.muted)}
			/>
			{inputs.length > 1 &&
				inputs.map((input) => (
					<div key={input.id} className="cc-line" aria-current={input.is_default || undefined}>
						<span>{input.name}</span>
						{input.is_default && <Check size={15} strokeWidth={2.4} />}
					</div>
				))}
		</>
	);
}

/** The programs that have sound: mute one, or send it to another output. */
function Programs({ outputs }: { outputs: AudioOutput[] }) {
	const [programs, setPrograms] = useState<ReturnType<typeof groupPrograms>>([]);
	const [choosing, setChoosing] = useState<string | null>(null);
	useEffect(() => {
		invoke<AudioMeter[]>("get_audio_meters")
			.then((meters) => setPrograms(groupPrograms(meters)))
			.catch((e) => console.error("get_audio_meters failed:", e));
	}, []);
	if (!programs.length) return null;
	const mute = (pids: number[], muted: boolean) => {
		setPrograms((all) => all.map((one) => (one.pids === pids ? { ...one, muted } : one)));
		for (const pid of pids) void run("set_app_muted", { pid, muted });
	};
	const route = async (pids: number[], deviceId: string) => {
		setChoosing(null);
		try {
			const done = await Promise.all(
				pids.map((pid) => invoke<boolean>("set_app_audio_output", { pid, deviceId }))
			);
			// This version of Windows doesn't let it: its own page does.
			if (done.includes(false)) void run("open_app", { appName: "ms-settings:apps-volume" });
		} catch (e) {
			console.error("set_app_audio_output failed:", e);
		}
	};
	const choices = [{ id: "", name: t("wire3c.controls.defaultOutput") }, ...outputs];
	return (
		<>
			<h4 className="cc-section">{t("wire3c.controls.programs")}</h4>
			{programs.map(({ name, pids, muted }) => {
				const key = String(pids[0]);
				const muteLabel = t(`wire3c.controls.${muted ? "unmuteApp" : "muteApp"}`, { name });
				return (
					<div key={key} className="cc-app">
						<div className="cc-app-row">
							<button
								type="button"
								aria-expanded={choosing === key}
								title={t("wire3c.controls.outputOf", { name })}
								onClick={() => setChoosing(choosing === key ? null : key)}
							>
								<span>{name}</span>
								<ChevronRight size={15} strokeWidth={2.2} className="dir-flip" />
							</button>
							<button
								type="button"
								aria-label={muteLabel}
								title={muteLabel}
								aria-pressed={muted}
								onClick={() => mute(pids, !muted)}
							>
								{muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
							</button>
						</div>
						{choosing === key && (
							<div
								className="cc-chips"
								role="group"
								aria-label={t("wire3c.controls.outputOf", { name })}
							>
								{choices.map((output) => (
									<button key={output.id} type="button" onClick={() => route(pids, output.id)}>
										<span>{output.name}</span>
									</button>
								))}
							</div>
						)}
					</div>
				);
			})}
		</>
	);
}

/** Where the sound plays, in place of the rest of the panel. */
export function AudioOutputs({ onClose }: { onClose: () => void }) {
	const [outputs, setOutputs] = useState<AudioOutput[] | null>(null);
	const hiddenRaw = useSettingValue("bloom-audio-hidden-outputs", "[]");
	const hiddenIds = parseNames(hiddenRaw);
	useEffect(() => {
		invoke<AudioOutput[]>("get_audio_outputs")
			.then(setOutputs)
			.catch((e) => {
				console.error("get_audio_outputs failed:", e);
				setOutputs([]);
			});
	}, []);
	const visibleOutputs = outputs?.filter((o) => o.is_default || !hiddenIds.includes(o.id)) ?? null;
	const hideOutput = (id: string) => {
		if (hiddenIds.includes(id)) return;
		setSettingValue("bloom-audio-hidden-outputs", JSON.stringify([...hiddenIds, id]));
	};
	const iconFor = (kind?: AudioOutput["kind"]) => {
		if (kind === "headphones" || kind === "handsfree") return <Headphones size={14} strokeWidth={2} />;
		if (kind === "hdmi") return <Monitor size={14} strokeWidth={2} />;
		return <Speaker size={14} strokeWidth={2} />;
	};
	return (
		<div className="cc-sheet" role="group" aria-label={t("notch.commandCenter.outputs")}>
			<button type="button" className="cc-sheet-back" data-escape="" autoFocus onClick={onClose}>
				<ChevronLeft size={15} strokeWidth={2.2} className="dir-flip" />
				{t("notch.commandCenter.outputs")}
			</button>
			<div className="cc-sheet-list qp-list">
				{visibleOutputs?.length === 0 && <p>{t("notch.commandCenter.noOutputs")}</p>}
				{visibleOutputs?.map((output) => (
					<button
						key={output.id}
						type="button"
						aria-pressed={output.is_default}
						title={output.is_default ? output.name : t("notch.commandCenter.hideOutputHint")}
						onClick={() => {
							void run("set_audio_output", { id: output.id });
							onClose();
						}}
						onContextMenu={(e) => {
							if (output.is_default) return;
							e.preventDefault();
							hideOutput(output.id);
						}}
					>
						{iconFor(output.kind)}
						<span>{output.name}</span>
						{output.is_default && <Check size={15} strokeWidth={2.4} />}
					</button>
				))}
				<Microphones />
				<Programs outputs={visibleOutputs ?? []} />
			</div>
		</div>
	);
}

const POWER_ACTIONS = ["sleep", "signOut", "restart", "shutDown"] as const;

/** Sleep and the ones that close everything, which ask once more. */
function PowerActions({ onClose }: { onClose: () => void }) {
	const [asked, setAsked] = useState<string | null>(null);
	const askedAt = useRef(0);
	const choose = (action: (typeof POWER_ACTIONS)[number]) => {
		// A double press is not a second answer.
		if (CLOSES_ALL.includes(action)) {
			if (asked !== action) {
				askedAt.current = performance.now();
				return setAsked(action);
			}
			if (performance.now() - askedAt.current < 500) return;
		}
		void run("power_action", { action });
		onClose();
	};
	return (
		<div className="cc-sheet" role="group" aria-label={t("notch.commandCenter.power")}>
			<button type="button" className="cc-sheet-back" data-escape="" autoFocus onClick={onClose}>
				<ChevronLeft size={15} strokeWidth={2.2} className="dir-flip" />
				{t("notch.commandCenter.power")}
			</button>
			<div className="cc-sheet-list qp-list">
				{POWER_ACTIONS.map((action) => (
					<button key={action} type="button" onClick={() => choose(action)}>
						<span>{t(`notch.search.actions.${action}.label`)}</span>
						{asked === action && <strong role="status">{t("notch.search.confirm")}</strong>}
					</button>
				))}
			</div>
		</div>
	);
}

/** The numbers DDC/CI gives the inputs (VCP 0x60). */
const INPUTS = [
	[15, "DisplayPort 1"],
	[16, "DisplayPort 2"],
	[17, "HDMI 1"],
	[18, "HDMI 2"],
	[27, "USB-C"]
] as const;

/** Each monitor has its own throttles: DDC/CI is slow, and one must not hold back another. */
function MonitorControls({
	monitor,
	onChange
}: {
	monitor: Monitor;
	onChange: (patch: Partial<Monitor>) => void;
}) {
	const { id: monitorId, name } = monitor;
	const sendBrightness = useTrailingThrottle(
		(percent: number) => void run("set_monitor_brightness", { monitorId, percent }),
		120
	);
	const sendContrast = useTrailingThrottle(
		(percent: number) => void run("set_monitor_contrast", { monitorId, percent }),
		120
	);
	const [asked, setAsked] = useState<number | null>(null);
	const askedAt = useRef(0);
	// Another input leaves this screen without a picture, so it asks once more.
	const choose = (vcpInput: number) => {
		if (vcpInput === monitor.input_source) return setAsked(null);
		if (asked !== vcpInput) {
			askedAt.current = performance.now();
			return setAsked(vcpInput);
		}
		if (performance.now() - askedAt.current < 500) return;
		setAsked(null);
		onChange({ input_source: vcpInput });
		void run("set_monitor_input", { monitorId, vcpInput });
	};
	return (
		<>
			<h4 className="cc-section">{name}</h4>
			<LevelBar
				icon={Sun}
				label={t("wire3c.controls.brightnessOf", { name })}
				percent={monitor.brightness}
				wheel={false}
				onPercent={(brightness) => {
					onChange({ brightness });
					sendBrightness(brightness);
				}}
			/>
			{monitor.supports_contrast && (
				<LevelBar
					icon={Contrast}
					label={t("wire3c.controls.contrastOf", { name })}
					percent={monitor.contrast ?? 50}
					wheel={false}
					onPercent={(contrast) => {
						onChange({ contrast });
						sendContrast(contrast);
					}}
				/>
			)}
			{monitor.supports_input && (
				<div className="cc-chips" role="group" aria-label={t("wire3c.controls.inputOf", { name })}>
					{INPUTS.map(([value, label]) => (
						<button
							key={value}
							type="button"
							aria-pressed={monitor.input_source === value}
							onClick={() => choose(value)}
						>
							<span>{label}</span>
							{asked === value && <strong role="status">{t("notch.search.confirm")}</strong>}
						</button>
					))}
				</div>
			)}
		</>
	);
}

function Monitors({
	monitors,
	onChange,
	onClose
}: {
	monitors: Monitor[];
	onChange: (id: string, patch: Partial<Monitor>) => void;
	onClose: () => void;
}) {
	return (
		<div className="cc-sheet" role="group" aria-label={t("wire3c.controls.monitors")}>
			<button type="button" className="cc-sheet-back" data-escape="" autoFocus onClick={onClose}>
				<ChevronLeft size={15} strokeWidth={2.2} className="dir-flip" />
				{t("wire3c.controls.monitors")}
			</button>
			<div className="cc-sheet-list qp-list">
				{monitors.map((monitor) => (
					<MonitorControls
						key={monitor.id}
						monitor={monitor}
						onChange={(patch) => onChange(monitor.id, patch)}
					/>
				))}
			</div>
		</div>
	);
}

interface PixelGrid {
	hex: string;
	size: number;
	/** RGBA, row by row from the top left. */
	pixels: number[];
}

/** A magnifier of what is under the pointer while it is dragged from here to anywhere. */
function ColorPicker({
	onClose,
	onPinChange
}: {
	onClose: () => void;
	onPinChange?: (pinned: boolean) => void;
}) {
	const [history, setHistory] = useState(() => parseColors(localStorage.getItem(HISTORY_KEY)));
	const [picked, setPicked] = useState<string | null>(history[0] ?? null);
	const [live, setLive] = useState<PixelGrid | null>(null);
	const [dragging, setDragging] = useState(false);
	const [copied, setCopied] = useState<string | null>(null);
	const canvas = useRef<HTMLCanvasElement>(null);
	const drag = useRef(false);
	const pin = useRef(onPinChange);
	pin.current = onPinChange;
	// One request at a time, about 30 a second; the newest point wins.
	const next = useRef<{ x: number; y: number } | null>(null);
	const reading = useRef<Promise<void> | null>(null);
	const last = useRef<PixelGrid | null>(null);
	const before = useRef<PixelGrid | null>(null);

	useEffect(
		() => () => {
			if (drag.current) pin.current?.(false);
			drag.current = false;
			next.current = null;
		},
		[]
	);
	useEffect(() => {
		const context = canvas.current?.getContext("2d");
		if (!context || !canvas.current || !live) return;
		canvas.current.width = canvas.current.height = live.size;
		context.putImageData(
			new ImageData(new Uint8ClampedArray(live.pixels), live.size, live.size),
			0,
			0
		);
	}, [live]);

	const read = async () => {
		while (next.current) {
			const point = next.current;
			next.current = null;
			const rest = new Promise((resolve) => setTimeout(resolve, 33));
			try {
				last.current = await invoke<PixelGrid>("capture_pixel_grid", { ...point, radius: 7 });
				setLive(last.current);
			} catch (e) {
				// Off every screen: what was read before stays.
				console.error("capture_pixel_grid failed:", e);
			}
			await rest;
		}
		reading.current = null;
	};
	const sample = (e: PointerEvent) => {
		next.current = {
			x: Math.round(e.screenX * devicePixelRatio),
			y: Math.round(e.screenY * devicePixelRatio)
		};
		reading.current ??= read();
	};
	const stop = () => {
		drag.current = false;
		setDragging(false);
		pin.current?.(false);
	};
	const release = async (e: PointerEvent) => {
		if (!drag.current) return;
		sample(e);
		stop();
		await reading.current;
		const hex = last.current?.hex;
		if (!hex) return;
		const colors = pushColor(parseColors(localStorage.getItem(HISTORY_KEY)), hex);
		localStorage.setItem(HISTORY_KEY, JSON.stringify(colors));
		setHistory(colors);
		setPicked(hex);
		setCopied(null);
	};

	const color = dragging ? (live?.hex ?? picked) : picked;
	return (
		<div className="cc-sheet" role="group" aria-label={t("wire3c.controls.picker")}>
			<button type="button" className="cc-sheet-back" data-escape="" autoFocus onClick={onClose}>
				<ChevronLeft size={15} strokeWidth={2.2} className="dir-flip" />
				{t("wire3c.controls.picker")}
			</button>
			<div className="cc-sheet-list qp-list">
				<div className="cc-picker">
					<div
						className="cc-loupe"
						role="img"
						aria-label={t("wire3c.controls.pickerHint")}
						title={t("wire3c.controls.pickerHint")}
						onPointerDown={(e) => {
							if (e.button !== 0) return;
							e.currentTarget.setPointerCapture(e.pointerId);
							drag.current = true;
							before.current = live;
							last.current = null;
							setDragging(true);
							pin.current?.(true);
							sample(e);
						}}
						onPointerMove={(e) => {
							if (drag.current) sample(e);
						}}
						onPointerUp={release}
						onPointerCancel={() => {
							if (!drag.current) return;
							next.current = null;
							stop();
							setLive(before.current);
						}}
					>
						<canvas ref={canvas} hidden={!live} />
						{live ? <i /> : <Pipette size={22} />}
					</div>
					{color ? (
						<div className="cc-formats">
							{Object.values(colorFormats(color)).map((value) => (
								<button
									key={value}
									type="button"
									title={t("wire3c.controls.copy", { value })}
									onClick={() =>
										writeText(value)
											.then(() => setCopied(value))
											.catch((e) => console.error("writeText failed:", e))
									}
								>
									<span>{value}</span>
									{copied === value && <strong role="status">{t("notch.search.copied")}</strong>}
								</button>
							))}
						</div>
					) : (
						<p>{t("wire3c.controls.pickerHint")}</p>
					)}
				</div>
				{color &&
					(["#ffffff", "#000000"] as const).map((other) => {
						const ratio = wcagContrast(color, other);
						return (
							<div key={other} className="cc-line">
								<span>{t(`wire3c.controls.${other === "#ffffff" ? "onWhite" : "onBlack"}`)}</span>
								{/* Cut, not rounded: 4.48 must not read as a passing 4.5. */}
								<span>
									{(Math.floor(ratio * 10) / 10).toFixed(1)}:1 ·{" "}
									{wcagLevel(ratio) ?? t("wire3c.controls.noLevel")}
								</span>
							</div>
						);
					})}
				{history.length > 0 && (
					<div className="cc-swatches" role="group" aria-label={t("wire3c.controls.history")}>
						{history.map((hex) => (
							<button
								key={hex}
								type="button"
								style={{ background: hex }}
								aria-label={hex}
								title={hex}
								aria-pressed={hex === picked}
								onClick={() => setPicked(hex)}
							/>
						))}
					</div>
				)}
			</div>
		</div>
	);
}

export function ControlCenter(props: ControlCenterProps) {
	useTranslation();
	const { wifi, network, bluetooth, volume, brightness } = props;
	const [buttons, setButtons] = useState(() =>
		parseButtons(localStorage.getItem("bloom-control-buttons") ?? DEFAULT_CONTROL_BUTTONS)
	);
	useSettingsSync({
		"bloom-control-buttons": {
			set: (value: unknown) => setButtons(parseButtons(String(value))),
			defaultValue: DEFAULT_CONTROL_BUTTONS
		}
	});
	const [sheet, setSheet] = useState<"outputs" | "power" | "monitors" | "picker" | null>(null);
	const picker = useFlag("bloom-control-picker");
	const [caps, setCaps] = useState<BrightnessCapabilities | null>(null);
	useEffect(() => {
		invoke<BrightnessCapabilities>("get_brightness_capabilities")
			.then(setCaps)
			.catch((e) => console.error("get_brightness_capabilities failed:", e));
	}, []);
	const [quick, setQuick] = useState<QuickState | null>(null);
	// Read again after a sheet: the sound one can mute the microphone.
	useEffect(() => {
		if (sheet) return;
		invoke<QuickState>("get_quick_state")
			.then(setQuick)
			.catch((e) => console.error("get_quick_state failed:", e));
	}, [sheet]);

	// Shows the change at once and takes it back if Windows refuses it.
	const change = (patch: Partial<QuickState>, command: string, args: Record<string, unknown>) => {
		if (!quick) return;
		setQuick({ ...quick, ...patch });
		invoke(command, args).catch((e) => {
			console.error(`${command} failed:`, e);
			setQuick(quick);
		});
	};

	const state = (on: boolean) => t(on ? "notch.commandCenter.on" : "notch.commandCenter.off");
	const actions: Record<
		ButtonId,
		{
			icon: LucideIcon;
			label: string;
			on?: boolean;
			off?: boolean;
			act: () => void;
			more?: () => void;
		}
	> = {
		focus: {
			icon: Moon,
			label: t("notch.commandCenter.focusHint", {
				state: t("notch.commandCenter.focusDnd", { state: state(props.focusMode) })
			}),
			on: props.focusMode,
			act: props.onToggleFocus,
			more: () => run("open_app", { appName: "ms-settings:notifications" })
		},
		battery: {
			icon: Leaf,
			label: t("notch.commandCenter.energySaver", { state: state(props.batterySaver) }),
			on: props.batterySaver,
			act: () => run("open_battery_saver_settings")
		},
		tray: {
			icon: LayoutGrid,
			label: t("notch.commandCenter.systemTray"),
			act: () => run("open_system_tray")
		},
		bell: {
			icon: Bell,
			label: t("notch.commandCenter.notificationCenter"),
			act: () => run("open_notification_center")
		},
		settings: {
			icon: Settings,
			label: t("notch.commandCenter.bloomSettings"),
			act: () => run("open_settings_window")
		},
		restart: {
			icon: RotateCw,
			label: t("notch.commandCenter.restartBloom"),
			act: () => run("restart_bloom")
		},
		mic: {
			icon: quick?.mic_muted ? MicOff : Mic,
			label: t(quick?.mic_muted ? "notch.commandCenter.micMuted" : "notch.commandCenter.mic"),
			on: quick?.mic_muted === true,
			off: quick?.mic_muted == null,
			act: () =>
				change({ mic_muted: !quick?.mic_muted }, "set_mic_muted", { muted: !quick?.mic_muted })
		},
		awake: {
			icon: Coffee,
			label: t("notch.commandCenter.keepAwake"),
			on: quick?.keep_awake === true,
			off: !quick,
			act: () =>
				change({ keep_awake: !quick?.keep_awake }, "set_keep_awake", { on: !quick?.keep_awake })
		},
		dark: {
			icon: SunMoon,
			label: t("notch.commandCenter.darkMode"),
			on: quick?.dark_mode === true,
			off: !quick,
			act: () =>
				change({ dark_mode: !quick?.dark_mode }, "set_windows_dark_mode", {
					dark: !quick?.dark_mode
				})
		},
		capture: {
			icon: Crop,
			label: t("notch.commandCenter.screenshot"),
			// Once it has folded, so the notch is not in the picture.
			act: () => {
				props.onClose();
				void startScreenshot();
			}
		},
		lock: { icon: Lock, label: t("notch.commandCenter.lock"), act: () => run("lock_windows") },
		night: {
			icon: Sunset,
			label: t("notch.commandCenter.nightLight"),
			on: quick?.night_light === true,
			act: () =>
				change({ night_light: !quick?.night_light }, "set_night_light", {
					on: !quick?.night_light
				}),
			more: () => run("open_app", { appName: "ms-settings:nightlight" })
		},
		power: {
			icon: Power,
			label: t("notch.commandCenter.power"),
			act: () => setSheet("power")
		}
	};
	const shown = buttons.filter((id) => id !== "night" || quick?.night_light != null);

	const volumePercent = Math.round(volume * 100);
	const VolumeIcon =
		volume === 0 ? VolumeX : volume < 0.33 ? Volume : volume < 0.67 ? Volume1 : Volume2;
	const BrightnessIcon = brightness < 34 ? SunDim : brightness < 67 ? SunMedium : Sun;
	const names = bluetooth.connectedNames;
	const cut = network !== null && !network.internet;
	const cable = network?.kind === "ethernet";
	const openNetworkSettings = () => run("open_app", { appName: "ms-settings:network" });

	const monitors = caps?.monitors.filter((monitor) => monitor.supports_ddc) ?? [];
	const noBrightness = hidesBrightness(caps);
	const patchMonitor = (id: string, patch: Partial<Monitor>) =>
		setCaps(
			(known) =>
				known && {
					...known,
					monitors: known.monitors.map((monitor) =>
						monitor.id === id ? { ...monitor, ...patch } : monitor
					)
				}
		);

	if (sheet) {
		return (
			<div className="cc" onClick={(e) => e.stopPropagation()}>
				{sheet === "outputs" ? (
					<AudioOutputs onClose={() => setSheet(null)} />
				) : sheet === "monitors" ? (
					<Monitors monitors={monitors} onChange={patchMonitor} onClose={() => setSheet(null)} />
				) : sheet === "picker" ? (
					<ColorPicker onClose={() => setSheet(null)} onPinChange={props.onPinChange} />
				) : (
					<PowerActions onClose={() => setSheet(null)} />
				)}
			</div>
		);
	}
	return (
		<div
			className="cc"
			role="group"
			aria-label={t("notch.commandCenter.label")}
			onClick={(e) => e.stopPropagation()}
		>
			<div className={`cc-row${noBrightness ? " is-single" : ""}`}>
				<LevelBar
					icon={VolumeIcon}
					label={t("notch.music.volume")}
					percent={volumePercent}
					muted={props.muted}
					toggleLabel={t(volume > 0 ? "ui.app.muteVolume" : "ui.app.restoreVolume")}
					onPercent={(percent) => props.onVolume(percent / 100)}
					onToggle={props.onToggleMute}
					more={{ label: t("notch.commandCenter.outputs"), onOpen: () => setSheet("outputs") }}
				/>
				{!noBrightness && (
					<LevelBar
						icon={BrightnessIcon}
						label={t("notch.commandCenter.brightness")}
						percent={brightness}
						toggleLabel={t(
							brightness > 0 ? "ui.app.minimizeBrightness" : "ui.app.restoreBrightness"
						)}
						onPercent={props.onBrightness}
						onToggle={props.onToggleBrightness}
						more={
							monitors.length
								? { label: t("wire3c.controls.monitors"), onOpen: () => setSheet("monitors") }
								: undefined
						}
					/>
				)}
			</div>

			<div className="cc-row">
				{cable || network?.kind === "cellular" ? (
					<NetworkCard
						icon={cable ? EthernetPort : Signal}
						name={t(cable ? "notch.commandCenter.cable" : "notch.commandCenter.mobile")}
						status={t(cut ? "notch.commandCenter.noInternet" : "notch.commandCenter.connected")}
						on={!cut}
						pressable={false}
						hint={t("notch.commandCenter.networkSettings")}
						// The Wi-Fi of a laptop on a cable stays at hand.
						openLabel={t(
							wifi?.enabled ? "ui.app.wiFiNetworks" : "notch.commandCenter.networkSettings"
						)}
						onToggle={openNetworkSettings}
						onOpen={wifi?.enabled ? props.onOpenWifi : openNetworkSettings}
					/>
				) : (
					<NetworkCard
						icon={wifi && !wifi.enabled ? WifiOff : Wifi}
						name="Wi-Fi"
						status={
							!wifi
								? "…"
								: cut && (wifi.connected || !wifi.enabled)
									? t("notch.commandCenter.noInternet")
									: !wifi.enabled
										? t("notch.commandCenter.off")
										: wifi.connected
											? (wifi.ssid ?? t("notch.commandCenter.connected"))
											: t("notch.commandCenter.notConnected")
						}
						on={wifi?.enabled ?? false}
						hint={t("ui.app.leftClickToToggleRightClickForNetworks")}
						openLabel={t("ui.app.wiFiNetworks")}
						onToggle={props.onToggleWifi}
						onOpen={props.onOpenWifi}
					/>
				)}
				<NetworkCard
					icon={Bluetooth}
					name="Bluetooth"
					status={
						!bluetooth.enabled
							? t("notch.commandCenter.off")
							: names.length === 1
								? names[0]
								: names.length > 1
									? tCount("ui.app.connectedCount", names.length)
									: t("notch.commandCenter.on")
					}
					on={bluetooth.enabled}
					hint={t("ui.app.leftClickToToggleRightClickForDevices")}
					openLabel={t("ui.app.bluetoothDevices")}
					onToggle={props.onToggleBluetooth}
					onOpen={props.onOpenBluetooth}
				/>
			</div>

			<div className="cc-modes">
				<ModePicker
					icon={PanelBottom}
					label={t("notch.commandCenter.dockLabel")}
					value={props.dockMode}
					onChange={props.onDockMode}
				/>
				<ModePicker
					icon={PanelTop}
					label={t("notch.commandCenter.islandLabel")}
					value={props.notchMode}
					onChange={props.onNotchMode}
				/>
			</div>

			{(shown.length > 0 || picker) && (
				<div className="cc-buttons">
					{shown.map((id) => {
						const { icon: Icon, label, on, off, act, more } = actions[id];
						return (
							<button
								key={id}
								type="button"
								className={`cc-button${on ? " is-on" : ""}`}
								disabled={off}
								aria-pressed={on}
								aria-label={label}
								title={label}
								onClick={act}
								onContextMenu={(e) => {
									e.preventDefault();
									e.stopPropagation();
									more?.();
								}}
							>
								<span className="cc-button-face">
									<Icon size={16} strokeWidth={2.1} />
								</span>
								<span className="cc-button-name">{t(`notch.commandCenter.short.${id}`)}</span>
							</button>
						);
					})}
					{picker && (
						<button
							type="button"
							className="cc-button"
							aria-label={t("wire3c.controls.picker")}
							title={t("wire3c.controls.picker")}
							onClick={() => setSheet("picker")}
						>
							<span className="cc-button-face">
								<Pipette size={16} strokeWidth={2.1} />
							</span>
							<span className="cc-button-name">{t("wire3c.controls.pickerShort")}</span>
						</button>
					)}
				</div>
			)}
		</div>
	);
}
