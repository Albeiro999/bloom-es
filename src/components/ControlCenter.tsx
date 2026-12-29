import { invoke } from "@tauri-apps/api/core";
import {
	Bell,
	Bluetooth,
	Check,
	ChevronLeft,
	ChevronRight,
	Coffee,
	Crop,
	EthernetPort,
	LayoutGrid,
	Leaf,
	Lock,
	Mic,
	MicOff,
	Moon,
	PanelBottom,
	PanelTop,
	Power,
	RotateCw,
	Settings,
	Signal,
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
import type { NetworkStatus } from "../hooks/useNetworkStatus";
import { useSettingsSync } from "../hooks/useSettingsSync";
import { wheelSteps } from "../hudSide";
import { t, tCount, useTranslation } from "../i18n";
import { startScreenshot } from "../screenshot";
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
}

function parseButtons(value: string): ButtonId[] {
	const ids = [...new Set(value.split(",").map((id) => id.trim()))];
	return ids
		.filter((id): id is ButtonId => (CONTROL_BUTTON_IDS as readonly string[]).includes(id))
		.slice(0, MAX_CONTROL_BUTTONS);
}

const run = (command: string, args?: Record<string, unknown>) =>
	invoke(command, args).catch((e) => console.error(`${command} failed:`, e));

/** A thick bar to drag, turn the wheel over or move with the arrow keys. Its icon mutes. */
function LevelBar({
	icon: Icon,
	label,
	percent,
	muted = false,
	toggleLabel,
	onPercent,
	onToggle,
	more
}: {
	icon: LucideIcon;
	label: string;
	percent: number;
	/** It reads 0 and has a level to go back to. */
	muted?: boolean;
	toggleLabel: string;
	onPercent: (percent: number) => void;
	onToggle: () => void;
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
	const move = (by: number) => (muted && by > 0 ? onToggle() : set(percent + by));
	const follow = (e: PointerEvent) => {
		const box = track.current?.getBoundingClientRect();
		if (box?.width) set(((e.clientX - box.left) / box.width) * 100);
	};
	const onKeyDown = (e: KeyboardEvent) => {
		const step = {
			ArrowRight: 2,
			ArrowUp: 2,
			ArrowLeft: -2,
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
			{more && <ChevronRight size={15} strokeWidth={2.2} />}
		</>
	);
	return (
		<div
			className="cc-bar"
			onWheel={(e) => {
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
					style={{ transform: `translateX(${percent - 100}%)` }}
				>
					<div className="cc-bar-face" style={{ transform: `translateX(${100 - percent}%)` }}>
						{face}
					</div>
				</div>
			</div>
			<button
				type="button"
				className="cc-bar-mute"
				aria-label={toggleLabel}
				aria-pressed={percent === 0}
				title={toggleLabel}
				onClick={onToggle}
			/>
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
				<ChevronRight size={15} strokeWidth={2.2} />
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
		const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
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
				<span className="cc-segment-thumb" style={{ transform: `translateX(${current * 100}%)` }} />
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

/** Where the sound plays, in place of the rest of the panel. */
export function AudioOutputs({ onClose }: { onClose: () => void }) {
	const [outputs, setOutputs] = useState<AudioOutput[] | null>(null);
	useEffect(() => {
		invoke<AudioOutput[]>("get_audio_outputs")
			.then(setOutputs)
			.catch((e) => {
				console.error("get_audio_outputs failed:", e);
				setOutputs([]);
			});
	}, []);
	return (
		<div className="cc-sheet" role="group" aria-label={t("notch.commandCenter.outputs")}>
			<button type="button" className="cc-sheet-back" data-escape="" autoFocus onClick={onClose}>
				<ChevronLeft size={15} strokeWidth={2.2} />
				{t("notch.commandCenter.outputs")}
			</button>
			<div className="cc-sheet-list qp-list">
				{outputs?.length === 0 && <p>{t("notch.commandCenter.noOutputs")}</p>}
				{outputs?.map((output) => (
					<button
						key={output.id}
						type="button"
						aria-pressed={output.is_default}
						onClick={() => {
							void run("set_audio_output", { id: output.id });
							onClose();
						}}
					>
						<span>{output.name}</span>
						{output.is_default && <Check size={15} strokeWidth={2.4} />}
					</button>
				))}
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
				<ChevronLeft size={15} strokeWidth={2.2} />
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
	const [sheet, setSheet] = useState<"outputs" | "power" | null>(null);
	const [quick, setQuick] = useState<QuickState | null>(null);
	useEffect(() => {
		invoke<QuickState>("get_quick_state")
			.then(setQuick)
			.catch((e) => console.error("get_quick_state failed:", e));
	}, []);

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

	if (sheet) {
		return (
			<div className="cc" onClick={(e) => e.stopPropagation()}>
				{sheet === "outputs" ? (
					<AudioOutputs onClose={() => setSheet(null)} />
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
			<div className="cc-row">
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
				<LevelBar
					icon={BrightnessIcon}
					label={t("notch.commandCenter.brightness")}
					percent={brightness}
					toggleLabel={t(brightness > 0 ? "ui.app.minimizeBrightness" : "ui.app.restoreBrightness")}
					onPercent={props.onBrightness}
					onToggle={props.onToggleBrightness}
				/>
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

			{shown.length > 0 && (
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
				</div>
			)}
		</div>
	);
}
