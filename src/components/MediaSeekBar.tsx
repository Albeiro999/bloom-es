import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { t, useTranslation } from "../i18n";

function formatTime(ms: number): string {
	if (ms <= 0) return "0:00";
	const totalSeconds = Math.floor(ms / 1000);
	const minutes = Math.floor(totalSeconds / 60);
	const seconds = totalSeconds % 60;
	return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function formatRemaining(elapsed: number, duration: number): string {
	const remaining = Math.max(0, duration - elapsed);
	const totalSeconds = Math.floor(remaining / 1000);
	const minutes = Math.floor(totalSeconds / 60);
	const seconds = totalSeconds % 60;
	return `-${minutes}:${seconds.toString().padStart(2, "0")}`;
}

/** Where the song is, to drag to another point. Nothing when its length is unknown. */
export function MediaSeekBar({
	mediaInfo,
	isPlaying
}: {
	mediaInfo: {
		position_ms?: number;
		duration_ms?: number;
		seek_enabled?: boolean;
		position_updated_at?: number;
	};
	isPlaying: boolean;
}) {
	useTranslation();
	const positionMs = mediaInfo.position_ms ?? 0;
	const durationMs = mediaInfo.duration_ms ?? 0;
	const seekEnabled = mediaInfo.seek_enabled ?? false;
	const positionUpdatedAt = mediaInfo.position_updated_at ?? 0;

	// Single source of truth: last known backend position + when it was received
	const backendPosRef = useRef(positionMs);
	const backendTimeRef = useRef(positionUpdatedAt || Date.now());
	const isSeekingRef = useRef(false);

	// Update refs when backend sends new position (ignore during seek)
	useEffect(() => {
		if (!isSeekingRef.current) {
			backendPosRef.current = positionMs;
			backendTimeRef.current = positionUpdatedAt || Date.now();
			// The tick below only runs while playing; a paused track still
			// shows positions that arrive from the backend (e.g. a seek).
			// isPlaying/durationMs are read from this render on purpose and are
			// not dependencies: re-running when playback starts would replace
			// a position set by a seek with the stale backend one.
			if (!isPlaying) setDisplayPosition(Math.min(positionMs, durationMs || Infinity));
		}
	}, [positionMs, positionUpdatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

	// displayPosition is the live, extrapolated position
	const [displayPosition, setDisplayPosition] = useState(() => {
		const elapsed = Date.now() - (positionUpdatedAt || Date.now());
		return Math.min(positionMs + (isPlaying ? elapsed : 0), durationMs || Infinity);
	});

	// Tick: extrapolate position every 250ms
	useEffect(() => {
		const tick = () => {
			if (isSeekingRef.current) return; // don't update during seek
			const elapsed = isPlaying ? Date.now() - backendTimeRef.current : 0;
			const pos = Math.min(backendPosRef.current + elapsed, durationMs || Infinity);
			setDisplayPosition(pos);
		};
		tick();
		// A paused track's position does not move, so there is nothing to tick.
		if (!isPlaying) return;
		const interval = setInterval(tick, 250);
		return () => clearInterval(interval);
	}, [isPlaying, durationMs]);

	// Seek handlers
	const handleSeekStart = useCallback(() => {
		isSeekingRef.current = true;
	}, []);

	const handleSeekChange = useCallback((e: ChangeEvent<HTMLInputElement>) => {
		setDisplayPosition(Number(e.target.value));
	}, []);

	const handleSeekEnd = useCallback(() => {
		// Mouseup and the lost pointer capture both end a drag; seek once.
		if (!isSeekingRef.current) return;
		const seekPos = displayPosition;
		isSeekingRef.current = false;
		// Update backend refs to the seek position so extrapolation continues from there
		backendPosRef.current = seekPos;
		backendTimeRef.current = Date.now();
		invoke("media_seek", { positionMs: seekPos }).catch(() => {});
	}, [displayPosition]);

	const progressPercent = durationMs > 0 ? (displayPosition / durationMs) * 100 : 0;

	if (durationMs <= 0) return null;
	return (
		<div className="cmp-row cmp-row-progress">
			<span className="cmp-time">{formatTime(displayPosition)}</span>
			<div className="cmp-track-bar">
				<div className="cmp-track-fill" style={{ width: `${progressPercent}%` }} />
				{seekEnabled && (
					<input
						type="range"
						className="cmp-seek"
						aria-label={t("notch.music.position")}
						min={0}
						max={durationMs}
						step={100}
						value={displayPosition}
						onMouseDown={handleSeekStart}
						onTouchStart={handleSeekStart}
						// Capture so a release outside the slider still ends the drag.
						onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
						onLostPointerCapture={handleSeekEnd}
						onChange={handleSeekChange}
						onMouseUp={handleSeekEnd}
						onTouchEnd={handleSeekEnd}
						onClick={(e) => e.stopPropagation()}
					/>
				)}
			</div>
			<span className="cmp-time">{formatRemaining(displayPosition, durationMs)}</span>
		</div>
	);
}
