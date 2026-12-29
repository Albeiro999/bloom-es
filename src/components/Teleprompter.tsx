import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Minus, Pause, Pencil, Play, Plus, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { t, useTranslation } from "../i18n";
import { isImeComposing } from "../ime";
import "./QuickPanel.css";
import "./Teleprompter.css";

const TEXT_KEY = "island-prompter-text";
const SETTINGS_KEY = "island-prompter-settings";
const MAX_LENGTH = 20000;

const LIMITS = {
	speed: { min: 10, max: 200, step: 5, initial: 40 },
	size: { min: 14, max: 48, step: 2, initial: 22 },
	opacity: { min: 30, max: 100, step: 5, initial: 100 }
};
type Setting = keyof typeof LIMITS;
type Settings = Record<Setting, number> & { hoverPause: boolean };

export function clampSetting(setting: Setting, value: unknown): number {
	const { min, max, initial } = LIMITS[setting];
	return typeof value === "number" && Number.isFinite(value)
		? Math.min(max, Math.max(min, value))
		: initial;
}

/** The delta is capped so that a stalled frame does not jump ahead. */
export function stepScroll(position: number, speed: number, deltaMs: number, max: number): number {
	const delta = Math.min(100, Math.max(0, deltaMs));
	return Math.min(max, position + (speed * delta) / 1000);
}

const read = (key: string) => {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
};

const write = (key: string, value: string) => {
	try {
		localStorage.setItem(key, value);
	} catch {
		/* storage unavailable or full */
	}
};

const readScript = () => (read(TEXT_KEY) ?? "").slice(0, MAX_LENGTH);

const readSettings = (): Settings => {
	let saved: Partial<Record<keyof Settings, unknown>> = {};
	try {
		saved = JSON.parse(read(SETTINGS_KEY) ?? "{}") ?? {};
	} catch {
		/* not JSON: defaults */
	}
	return {
		speed: clampSetting("speed", saved.speed),
		size: clampSetting("size", saved.size),
		opacity: clampSetting("opacity", saved.opacity),
		hoverPause: saved.hoverPause !== false
	};
};

// The notch window is WS_EX_NOACTIVATE: DOM focus alone cannot receive keys.
const focusWindow = () => void getCurrentWebviewWindow().setFocus().catch(console.error);

interface TeleprompterProps {
	active: boolean;
	/** "Hide while sharing the screen" is on. */
	captureHidden?: boolean;
	onHideFromCapture?: () => void;
	onPinChange?: (pinned: boolean) => void;
}

export function Teleprompter({
	active,
	captureHidden,
	onHideFromCapture,
	onPinChange
}: TeleprompterProps) {
	useTranslation();
	const [text, setText] = useState(readScript);
	const [settings, setSettings] = useState(readSettings);
	const [editing, setEditing] = useState(() => !text.trim());
	const [playing, setPlaying] = useState(false);
	const [hovered, setHovered] = useState(false);
	const [hidden, setHidden] = useState(() => document.hidden);
	const [focused, setFocused] = useState(false);
	const viewRef = useRef<HTMLDivElement>(null);
	const scriptRef = useRef<HTMLDivElement>(null);
	const position = useRef(0);
	const latest = useRef(text);
	const pending = useRef<number | undefined>(undefined);

	const flush = () => {
		if (pending.current === undefined) return;
		window.clearTimeout(pending.current);
		pending.current = undefined;
		write(TEXT_KEY, latest.current);
	};
	const flushRef = useRef(flush);
	flushRef.current = flush;

	useEffect(() => () => flushRef.current(), []);

	// While it plays too: it is read with the focus in the call's window.
	const pinned = active && (focused || playing);
	useEffect(() => {
		if (!pinned) return;
		onPinChange?.(true);
		return () => onPinChange?.(false);
	}, [pinned, onPinChange]);

	useEffect(() => write(SETTINGS_KEY, JSON.stringify(settings)), [settings]);

	useEffect(() => {
		const change = () => setHidden(document.hidden);
		document.addEventListener("visibilitychange", change);
		return () => document.removeEventListener("visibilitychange", change);
	}, []);

	const place = (next: number) => {
		position.current = next;
		if (scriptRef.current) scriptRef.current.style.transform = `translate3d(0, ${-next}px, 0)`;
	};
	// The last line stops on the reading line, which is where the first one starts.
	const end = () => {
		const script = scriptRef.current;
		if (!script) return 0;
		const line = parseFloat(getComputedStyle(script).lineHeight) || 0;
		return Math.max(0, script.offsetHeight - line);
	};

	const running = playing && active && !hidden && !editing && !(settings.hoverPause && hovered);
	useEffect(() => {
		if (!running) return;
		let frame = 0;
		let last: number | undefined;
		const tick = (now: number) => {
			const max = end();
			place(stepScroll(position.current, settings.speed, now - (last ?? now), max));
			last = now;
			if (position.current >= max) setPlaying(false);
			else frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [running, settings.speed]);

	// A new size or a rebuilt view keeps the place, within the new length.
	useEffect(() => {
		if (!editing && active) place(Math.min(position.current, end()));
	}, [editing, active, settings.size]);

	const nudge = (setting: Setting, direction: number) =>
		setSettings((s) => ({
			...s,
			[setting]: clampSetting(setting, s[setting] + direction * LIMITS[setting].step)
		}));
	const toggle = () => {
		if (!playing && position.current >= end()) place(0);
		setPlaying(!playing);
	};
	const restart = () => place(0);

	useEffect(() => {
		const view = viewRef.current;
		if (!view) return;
		const wheel = (e: WheelEvent) => {
			e.preventDefault();
			e.stopPropagation();
			// Shift turns the wheel sideways.
			const delta = e.deltaY || e.deltaX;
			if (delta) nudge(e.ctrlKey ? "size" : e.shiftKey ? "opacity" : "speed", delta < 0 ? 1 : -1);
		};
		view.addEventListener("wheel", wheel, { passive: false });
		return () => view.removeEventListener("wheel", wheel);
	}, [editing]);

	const stepper = (setting: Setting, value: string) => {
		const { min, max } = LIMITS[setting];
		const name = t(`islandWidgets.prompter.${setting}`);
		return (
			<div className="prompter-stepper" role="group" aria-label={name}>
				<button
					type="button"
					className="qp-icon-btn"
					aria-label={t("islandWidgets.prompter.less", { name })}
					disabled={settings[setting] <= min}
					onClick={() => nudge(setting, -1)}
				>
					<Minus />
				</button>
				<span title={name}>{value}</span>
				<button
					type="button"
					className="qp-icon-btn"
					aria-label={t("islandWidgets.prompter.more", { name })}
					disabled={settings[setting] >= max}
					onClick={() => nudge(setting, 1)}
				>
					<Plus />
				</button>
			</div>
		);
	};

	return (
		<div className="qp" onClick={(e) => e.stopPropagation()}>
			<div className="qp-header">
				<span className="qp-title">{t("islandWidgets.prompter.title")}</span>
				{editing ? (
					<button
						type="button"
						className="prompter-read"
						disabled={!text.trim()}
						onClick={() => {
							flush();
							setEditing(false);
							// Its keys work right away.
							focusWindow();
							requestAnimationFrame(() => viewRef.current?.focus());
						}}
					>
						{t("islandWidgets.prompter.read")}
					</button>
				) : (
					<>
						<button
							type="button"
							className="qp-icon-btn"
							aria-label={t(`islandWidgets.prompter.${playing ? "pause" : "play"}`)}
							onClick={toggle}
						>
							{playing ? <Pause /> : <Play />}
						</button>
						<button
							type="button"
							className="qp-icon-btn"
							aria-label={t("islandWidgets.prompter.restart")}
							onClick={restart}
						>
							<RotateCcw />
						</button>
						<button
							type="button"
							className="qp-icon-btn"
							aria-label={t("islandWidgets.prompter.edit")}
							onClick={() => {
								setPlaying(false);
								setHovered(false);
								place(0);
								setEditing(true);
							}}
						>
							<Pencil />
						</button>
					</>
				)}
			</div>
			{captureHidden !== true && (
				<div className="prompter-warning">
					<span>{t("islandWidgets.prompter.visible")}</span>
					{onHideFromCapture && (
						<button type="button" onClick={onHideFromCapture}>
							{t("islandWidgets.prompter.hide")}
						</button>
					)}
				</div>
			)}
			{editing ? (
				<textarea
					className="prompter-editor"
					value={text}
					maxLength={MAX_LENGTH}
					placeholder={t("islandWidgets.prompter.placeholder")}
					aria-label={t("islandWidgets.prompter.script")}
					onWheel={(e) => e.stopPropagation()}
					onMouseDown={focusWindow}
					onFocus={() => setFocused(true)}
					onBlur={() => {
						flush();
						setFocused(false);
					}}
					onChange={(e) => {
						latest.current = e.target.value;
						setText(e.target.value);
						window.clearTimeout(pending.current);
						pending.current = window.setTimeout(() => flushRef.current(), 400);
					}}
					onKeyDown={(e) => {
						e.stopPropagation();
						if (e.key === "Escape" && !isImeComposing(e)) e.currentTarget.blur();
					}}
				/>
			) : (
				<>
					<div
						ref={viewRef}
						className="prompter-view"
						tabIndex={0}
						role="region"
						aria-label={t("islandWidgets.prompter.reading")}
						onMouseDown={focusWindow}
						onFocus={() => setFocused(true)}
						onBlur={() => setFocused(false)}
						onMouseEnter={() => setHovered(true)}
						onMouseLeave={() => setHovered(false)}
						onKeyDown={(e) => {
							if (isImeComposing(e) || e.ctrlKey || e.altKey || e.metaKey) return;
							const key = e.key.toLowerCase();
							if (key === " ") toggle();
							else if (key === "arrowup") nudge("speed", 1);
							else if (key === "arrowdown") nudge("speed", -1);
							else if (key === "r") restart();
							else if (key === "+" || key === "=") nudge("size", 1);
							else if (key === "-") nudge("size", -1);
							else return;
							e.preventDefault();
							e.stopPropagation();
						}}
					>
						<div className="prompter-fade">
							<div
								ref={scriptRef}
								className="prompter-script"
								style={{ fontSize: settings.size, opacity: settings.opacity / 100 }}
							>
								{text}
							</div>
						</div>
					</div>
					<div className="prompter-controls">
						{stepper("speed", t("islandWidgets.prompter.speedValue", { value: settings.speed }))}
						{stepper("size", `${settings.size} px`)}
						{stepper("opacity", `${settings.opacity}%`)}
					</div>
					<div className="prompter-hover">
						<span>{t("islandWidgets.prompter.hoverPause")}</span>
						<button
							type="button"
							className={`qp-switch ${settings.hoverPause ? "on" : ""}`}
							role="switch"
							aria-checked={settings.hoverPause}
							aria-label={t("islandWidgets.prompter.hoverPause")}
							onClick={() => setSettings((s) => ({ ...s, hoverPause: !s.hoverPause }))}
						>
							<span />
						</button>
					</div>
				</>
			)}
		</div>
	);
}
