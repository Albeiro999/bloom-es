import { invoke } from "@tauri-apps/api/core";
import { Mic, RefreshCw, Square, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { t, useTranslation } from "../i18n";
import { motionReduced } from "../motion";
import { openCamera } from "./MirrorNotch";
import "./QuickPanel.css";
import "./VoiceRecorder.css";

const MAX_MS = 60 * 60 * 1000;
/** Shorter than this, an interrupted recording is not worth a file. */
const MIN_MS = 1000;

export type VoiceState =
	| "idle"
	| "starting"
	| "recording"
	| "saving"
	| "saved"
	| "denied"
	| "missing"
	| "busy"
	| "unavailable"
	| "failed";

const stateOf = (error: unknown): VoiceState => {
	const name = (error as { name?: string } | null)?.name;
	if (name === "NotAllowedError" || name === "SecurityError") return "denied";
	if (name === "NotFoundError" || name === "OverconstrainedError") return "missing";
	if (name === "NotSupportedError") return "unavailable";
	return "busy";
};

const FORMATS = [
	{ mime: "audio/mp4;codecs=mp4a.40.2", ext: "m4a" },
	{ mime: "audio/webm;codecs=opus", ext: "webm" },
	{ mime: "audio/ogg;codecs=opus", ext: "ogg" }
];

export function pickFormat(isSupported: (mime: string) => boolean): { mime: string; ext: string } {
	return FORMATS.find((format) => isSupported(format.mime)) ?? { mime: "", ext: "webm" };
}

export function formatElapsed(ms: number): string {
	const total = Math.floor(ms / 1000);
	const hours = Math.floor(total / 3600);
	const minutes = Math.floor(total / 60) % 60;
	const seconds = String(total % 60).padStart(2, "0");
	return hours
		? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
		: `${minutes}:${seconds}`;
}

/** A recording under way. */
export interface Take {
	/** Stops it and gives what was recorded. */
	stop: () => Promise<Blob>;
	/** Frees what draws it. */
	close: () => void;
}

interface MemoOptions {
	open: () => Promise<MediaStream>;
	/** `onEnded`: the microphone went away by itself. */
	record: (stream: MediaStream, onEnded: () => void) => Take;
	save: (blob: Blob) => Promise<string>;
	onState: (state: VoiceState) => void;
	onSaved: (path: string) => void;
	now?: () => number;
}

/** The life of one voice note, apart from React: the microphone is on only between start and stop. */
export function createMemo({
	open,
	record,
	save,
	onState,
	onSaved,
	now = () => performance.now()
}: MemoOptions) {
	let state: VoiceState = "idle";
	let release: (() => void) | null = null;
	let take: Take | null = null;
	/** Kept until it is saved or discarded. */
	let pending: Blob | null = null;
	let startedAt = 0;
	let limit: ReturnType<typeof setTimeout> | undefined;

	const set = (next: VoiceState) => {
		state = next;
		onState(next);
	};
	const releaseMic = () => {
		release?.();
		release = null;
	};
	/** Turns everything off at once; the data comes later. */
	const end = () => {
		clearTimeout(limit);
		const current = take;
		take = null;
		const data = current?.stop();
		releaseMic();
		current?.close();
		return data;
	};
	const store = async (blob: Blob) => {
		pending = blob;
		set("saving");
		try {
			const path = await save(blob);
			pending = null;
			onSaved(path);
			set("saved");
		} catch (error) {
			console.error(error);
			set("failed");
		}
	};
	const stop = () => {
		if (state !== "recording") return;
		const data = end();
		set("saving");
		data?.then(
			(blob) => (blob.size ? store(blob) : set("idle")),
			(error) => {
				console.error(error);
				set("failed");
			}
		);
	};
	const discard = () => {
		void end()?.catch(console.error);
		pending = null;
		set("idle");
	};

	return {
		start() {
			if (state === "starting" || state === "recording" || state === "saving" || pending) return;
			set("starting");
			release = openCamera(
				open,
				(stream) => {
					try {
						take = record(stream, stop);
					} catch (error) {
						console.error(error);
						releaseMic();
						set("unavailable");
						return;
					}
					startedAt = now();
					limit = setTimeout(stop, MAX_MS);
					set("recording");
				},
				(error) => set(stateOf(error))
			);
		},
		stop,
		discard,
		retry() {
			if (state === "failed" && pending) void store(pending);
		},
		/** Off screen or gone: saves what is worth saving. */
		suspend() {
			if (state === "starting") discard();
			else if (state === "recording") {
				if (now() - startedAt >= MIN_MS) stop();
				else discard();
			}
		},
		elapsed: () => (state === "recording" ? now() - startedAt : 0)
	};
}

const format = () => pickFormat((mime) => MediaRecorder.isTypeSupported(mime));

async function openMicrophone() {
	const media = navigator.mediaDevices;
	if (!media || typeof MediaRecorder === "undefined") {
		throw new DOMException("No recording here", "NotSupportedError");
	}
	return media.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
}

async function saveMemo(blob: Blob) {
	const url = await new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(reader.result as string);
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(blob);
	});
	return invoke<string>("save_voice_memo", {
		bytesBase64: url.slice(url.lastIndexOf(",") + 1),
		ext: format().ext
	});
}

/** The live wave, drawn by hand: no render per frame. Returns what stops it. */
function drawWave(stream: MediaStream, canvas: HTMLCanvasElement): () => void {
	const context = new AudioContext();
	const analyser = context.createAnalyser();
	analyser.fftSize = 1024;
	// Never to the destination: it would play the microphone back.
	context.createMediaStreamSource(stream).connect(analyser);
	void context.resume().catch(console.error);
	const samples = new Float32Array(analyser.fftSize);
	const still = motionReduced();
	const step = still ? 125 : 32;
	const levels: number[] = [];
	const style = getComputedStyle(canvas);
	const [ink, accent] = [style.color, style.caretColor];
	let frame = 0;
	let last = 0;

	const draw = (time: number) => {
		frame = requestAnimationFrame(draw);
		if (time - last < step) return;
		last = time;
		const paint = canvas.getContext("2d");
		const { clientWidth: width, clientHeight: height } = canvas;
		if (!paint || !width) return;
		const scale = window.devicePixelRatio || 1;
		if (canvas.width !== Math.round(width * scale)) canvas.width = Math.round(width * scale);
		if (canvas.height !== Math.round(height * scale)) canvas.height = Math.round(height * scale);
		paint.setTransform(scale, 0, 0, scale, 0, 0);
		paint.clearRect(0, 0, width, height);

		analyser.getFloatTimeDomainData(samples);
		let sum = 0;
		for (const sample of samples) sum += sample * sample;
		const level = Math.min(1, Math.sqrt(sum / samples.length) * 4);
		const bar = (x: number, wide: number, value: number, color: string) => {
			const tall = Math.max(3, value * height);
			paint.fillStyle = color;
			paint.beginPath();
			paint.roundRect(x, (height - tall) / 2, wide, tall, 1.5);
			paint.fill();
		};
		if (still) return bar(width / 2 - 12, 24, level, accent);
		levels.push(level);
		if (levels.length > Math.floor(width / 5))
			levels.splice(0, levels.length - Math.floor(width / 5));
		levels.forEach((value, i) => {
			const newest = i === levels.length - 1;
			bar(width - (levels.length - i) * 5 + 2, 3, value, newest ? accent : ink);
		});
	};
	frame = requestAnimationFrame(draw);
	return () => {
		cancelAnimationFrame(frame);
		void context.close().catch(console.error);
	};
}

function recordStream(
	stream: MediaStream,
	onEnded: () => void,
	canvas: HTMLCanvasElement | null
): Take {
	const { mime } = format();
	const recorder = new MediaRecorder(stream, {
		...(mime && { mimeType: mime }),
		audioBitsPerSecond: 64000
	});
	const chunks: Blob[] = [];
	recorder.ondataavailable = (e) => chunks.push(e.data);
	// Listened from the start: an unplugged microphone stops the recorder by itself.
	const done = new Promise<Blob>((resolve) => {
		recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || mime }));
	});
	recorder.onerror = onEnded;
	stream.getTracks().forEach((track) => track.addEventListener("ended", onEnded));
	recorder.start(1000);
	let close = () => {};
	try {
		if (canvas) close = drawWave(stream, canvas);
	} catch (error) {
		console.error(error);
	}
	return {
		stop: () => {
			if (recorder.state !== "inactive") recorder.stop();
			return done;
		},
		close
	};
}

export function VoiceRecorder({
	active,
	onSaved,
	onPinChange,
	onElapsed
}: {
	/** On screen and the Island open: going false discards nothing already saved, but turns the microphone off. */
	active: boolean;
	/** The file, ready for the Shelf. */
	onSaved: (path: string) => void;
	/** Keeps the notch open while it records or saves. */
	onPinChange?: (pinned: boolean) => void;
	/** Tells the pill what to show while it records, once per second. Null: nothing. */
	onElapsed?: (seconds: number | null) => void;
}) {
	useTranslation();
	const [state, setState] = useState<VoiceState>("idle");
	const [seconds, setSeconds] = useState(0);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const callbacks = useRef({ onSaved, onPinChange, onElapsed });
	callbacks.current = { onSaved, onPinChange, onElapsed };
	const [memo] = useState(() =>
		createMemo({
			open: openMicrophone,
			record: (stream, onEnded) => recordStream(stream, onEnded, canvasRef.current),
			save: saveMemo,
			onState: setState,
			onSaved: (path) => callbacks.current.onSaved(path)
		})
	);
	const recording = state === "recording";
	const working = state === "starting" || recording || state === "saving";

	useEffect(() => {
		if (!active) memo.suspend();
	}, [active, memo]);

	useEffect(() => {
		window.addEventListener("pagehide", memo.suspend);
		return () => {
			window.removeEventListener("pagehide", memo.suspend);
			memo.suspend();
			callbacks.current.onPinChange?.(false);
			callbacks.current.onElapsed?.(null);
		};
	}, [memo]);

	useEffect(() => {
		callbacks.current.onPinChange?.(active && working);
	}, [active, working]);

	useEffect(() => {
		if (!recording) return;
		setSeconds(0);
		const timer = setInterval(() => setSeconds(Math.floor(memo.elapsed() / 1000)), 200);
		return () => clearInterval(timer);
	}, [recording, memo]);

	useEffect(() => {
		callbacks.current.onElapsed?.(recording ? seconds : null);
	}, [recording, seconds]);

	const time = formatElapsed(seconds * 1000);
	const mainLabel = t(
		`surfaces4c.voice.${recording ? "stop" : state === "saved" ? "again" : "record"}`
	);
	return (
		<div className="qp" onClick={(e) => e.stopPropagation()}>
			<div className="qp-header">
				<span className="qp-title">{t("surfaces4c.voice.title")}</span>
				{(recording || state === "failed") && (
					<button
						type="button"
						className="qp-icon-btn"
						aria-label={t("surfaces4c.voice.discard")}
						title={t("surfaces4c.voice.discard")}
						onClick={memo.discard}
					>
						<Trash2 />
					</button>
				)}
			</div>
			<div className="voice-stage">
				<canvas ref={canvasRef} className="voice-wave" hidden={!recording} aria-hidden="true" />
				{recording ? (
					<span
						className="voice-time"
						role="timer"
						aria-label={t("surfaces4c.voice.elapsed", { time })}
					>
						{time}
					</span>
				) : (
					<p className="voice-message" role="status">
						{t(`surfaces4c.voice.${state === "idle" ? "hint" : state}`)}
					</p>
				)}
			</div>
			<div className="voice-actions">
				{state === "failed" ? (
					<button type="button" className="qp-btn primary" onClick={memo.retry}>
						<RefreshCw />
						{t("surfaces4c.voice.retry")}
					</button>
				) : (
					<button
						type="button"
						className="voice-main"
						aria-label={mainLabel}
						title={mainLabel}
						disabled={state === "starting" || state === "saving"}
						onClick={recording ? memo.stop : memo.start}
					>
						{recording ? <Square fill="currentColor" /> : <Mic />}
					</button>
				)}
			</div>
		</div>
	);
}
