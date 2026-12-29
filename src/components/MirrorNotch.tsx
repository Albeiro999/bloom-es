import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { t, useTranslation } from "../i18n";
import "./QuickPanel.css";
import "./MirrorNotch.css";

const KEY = "island-mirror-camera";

export type MirrorState = "starting" | "live" | "denied" | "missing" | "busy" | "unavailable";

const stateOf = (error: unknown): MirrorState => {
	const name = (error as { name?: string } | null)?.name;
	if (name === "NotAllowedError" || name === "SecurityError") return "denied";
	if (name === "NotFoundError" || name === "OverconstrainedError") return "missing";
	return "busy";
};

const stopTracks = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop());

/**
 * One camera request that can be cancelled at any moment. getUserMedia cannot be
 * aborted, so a stream arriving after stop() is turned off here, never handed on:
 * that is what keeps the camera light from staying on.
 */
export function openCamera(
	open: () => Promise<MediaStream>,
	onStream: (stream: MediaStream) => void,
	onError: (error: unknown) => void
): () => void {
	let cancelled = false;
	let live: MediaStream | null = null;
	open().then(
		(stream) => {
			if (cancelled) return stopTracks(stream);
			live = stream;
			onStream(stream);
		},
		(error) => {
			if (!cancelled) onError(error);
		}
	);
	return () => {
		cancelled = true;
		if (live) stopTracks(live);
		live = null;
	};
}

const readCamera = () => {
	try {
		return localStorage.getItem(KEY) ?? "";
	} catch {
		return "";
	}
};

const saveCamera = (id: string) => {
	try {
		localStorage.setItem(KEY, id);
	} catch {
		/* storage unavailable */
	}
};

interface MirrorNotchProps {
	active: boolean;
	onPinChange?: (pinned: boolean) => void;
}

export function MirrorNotch({ active, onPinChange }: MirrorNotchProps) {
	useTranslation();
	const [state, setState] = useState<MirrorState>("starting");
	const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
	const [camera, setCamera] = useState(readCamera);
	/** The one on screen: without a choice, or with it unplugged, the system picks. */
	const [current, setCurrent] = useState("");
	const [attempt, setAttempt] = useState(0);
	const videoRef = useRef<HTMLVideoElement>(null);

	useEffect(() => () => onPinChange?.(false), [onPinChange]);

	useEffect(() => {
		if (!active) return;
		const media = navigator.mediaDevices;
		if (!media) {
			setState("unavailable");
			return;
		}
		const video = videoRef.current;
		let release: (() => void) | null = null;
		let disposed = false;

		const stop = () => {
			release?.();
			release = null;
			if (video) video.srcObject = null;
		};
		const list = () =>
			void media.enumerateDevices().then(
				(devices) => {
					// Without permission the ids come empty.
					if (!disposed) setCameras(devices.filter((d) => d.kind === "videoinput" && d.deviceId));
				},
				() => {}
			);
		const start = (id: string) => {
			stop();
			if (document.hidden) return;
			setState("starting");
			release = openCamera(
				() =>
					media.getUserMedia({
						video: id ? { deviceId: { exact: id } } : true,
						audio: false
					}),
				(stream) => {
					const [track] = stream.getVideoTracks();
					setCurrent(track?.getSettings().deviceId ?? "");
					track?.addEventListener("ended", () => {
						stop();
						setState("missing");
					});
					if (video) video.srcObject = stream;
					setState("live");
					list();
				},
				(error) => {
					if (id && (error as { name?: string }).name === "OverconstrainedError") start("");
					else setState(stateOf(error));
				}
			);
		};
		const visibility = () => (document.hidden ? stop() : start(camera));

		start(camera);
		document.addEventListener("visibilitychange", visibility);
		window.addEventListener("pagehide", stop);
		media.addEventListener("devicechange", list);
		return () => {
			disposed = true;
			document.removeEventListener("visibilitychange", visibility);
			window.removeEventListener("pagehide", stop);
			media.removeEventListener("devicechange", list);
			stop();
		};
	}, [active, camera, attempt]);

	const failed = state !== "starting" && state !== "live";
	return (
		<div className="qp" onClick={(e) => e.stopPropagation()}>
			<div className="qp-header">
				<span className="qp-title">{t("islandWidgets.mirror.title")}</span>
				{cameras.length > 1 && (
					<select
						className="mirror-select"
						aria-label={t("islandWidgets.mirror.camera")}
						value={current}
						onMouseDown={() => {
							// The notch window is WS_EX_NOACTIVATE: the list needs it focused.
							void getCurrentWebviewWindow().setFocus().catch(console.error);
						}}
						onFocus={() => onPinChange?.(true)}
						onBlur={() => onPinChange?.(false)}
						onChange={(e) => {
							saveCamera(e.target.value);
							setCamera(e.target.value);
						}}
					>
						{cameras.map((c, i) => (
							<option key={c.deviceId} value={c.deviceId}>
								{c.label || t("islandWidgets.mirror.cameraNumber", { number: i + 1 })}
							</option>
						))}
					</select>
				)}
			</div>
			<div className="mirror-stage">
				<video
					ref={videoRef}
					autoPlay
					muted
					playsInline
					hidden={state !== "live"}
					aria-label={t("islandWidgets.mirror.preview")}
				/>
				{state !== "live" && (
					<div className="mirror-message" role="status">
						<p>{t(`islandWidgets.mirror.${state}`)}</p>
						{failed && (
							<button
								type="button"
								className="mirror-retry"
								onClick={() => setAttempt((n) => n + 1)}
							>
								<RefreshCw size={12} />
								{t("islandWidgets.mirror.retry")}
							</button>
						)}
					</div>
				)}
			</div>
		</div>
	);
}
