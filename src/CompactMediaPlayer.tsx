import { useState, useEffect, useReducer, useRef, useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";
import { m, AnimatePresence, useAnimation } from "framer-motion";
import { Moon, RotateCcw, RotateCw } from "lucide-react";
import { Visualizer } from "./App";
import {
	PlayIcon,
	PauseIcon,
	SkipBackIcon,
	SkipForwardIcon,
	MusicNoteIcon,
	SpeakerIcon,
	HeadphonesIcon,
	VolumeLowIcon,
	VolumeHighIcon
} from "./icons";
import { t, useTranslation } from "./i18n";
import { MediaSeekBar } from "./components/MediaSeekBar";
import { formatDuration } from "./batteryTooltip";
import {
	SKIP_BACK_MS,
	SKIP_FORWARD_MS,
	SLEEP_CHOICES,
	isLong,
	positionNow,
	skipTarget,
	sleepTimer,
	type MediaNow
} from "./mediaPro";
import "./mediaPro.css";

interface MediaInfo {
	title: string;
	artist: string;
	is_playing: boolean;
	has_media: boolean;
	artwork?: string[];
	position_ms?: number;
	duration_ms?: number;
	seek_enabled?: boolean;
	position_updated_at?: number;
}

interface CompactMediaPlayerProps {
	mediaInfo: MediaInfo;
	albumArtUrl: string | null;
	albumArtKey: number;
	/** Logo of the app playing media, shown when there is no album art. */
	sourceAppIcon?: string | null;
	isPlaying: boolean;
	visualizerEnabled: boolean;
	volume: number;
	volumeExpanded: boolean;
	onVolumeExpandedChange: (expanded: boolean) => void;
	onTogglePlayPause: () => void;
	onVolumeChange: (vol: number) => void;
	prevFront: ReturnType<typeof useAnimation>;
	prevBack: ReturnType<typeof useAnimation>;
	nextFront: ReturnType<typeof useAnimation>;
	nextBack: ReturnType<typeof useAnimation>;
	onAnimatePrev: () => void;
	onAnimateNext: () => void;
	/** Opens the app playing the media. Omitted by previews, which render it inert. */
	onOpenSource?: () => void;
	/** Shows where the sound can play. */
	onChooseOutput: () => void;
	/** The line being sung, under the artist. */
	lyrics: React.ReactNode;
}

const MARQUEE_SPEED = 30;
const MARQUEE_MIN_DURATION = 5;

function TitleMarquee({ title }: { title: string }) {
	const textRef = useRef<HTMLSpanElement>(null);
	const containerRef = useRef<HTMLSpanElement>(null);
	const [isOverflowing, setIsOverflowing] = useState(false);
	const [scrollDistance, setScrollDistance] = useState(0);
	const [scrollDuration, setScrollDuration] = useState(8);

	useEffect(() => {
		const check = () => {
			if (textRef.current && containerRef.current) {
				const textWidth = textRef.current.scrollWidth;
				const containerWidth = containerRef.current.clientWidth;
				const overflow = textWidth > containerWidth;
				setIsOverflowing(overflow);
				if (overflow) {
					const distance = textWidth - containerWidth;
					setScrollDistance(distance);
					setScrollDuration(Math.max(distance / MARQUEE_SPEED, MARQUEE_MIN_DURATION));
				}
			}
		};
		check();
		const observer = new ResizeObserver(check);
		if (containerRef.current) observer.observe(containerRef.current);
		return () => observer.disconnect();
	}, [title]);

	return (
		<span ref={containerRef} className="cmp-marquee-wrap">
			<span
				// Another song passes from the start.
				key={title}
				ref={textRef}
				className={`cmp-title ${isOverflowing ? "cmp-marquee" : ""}`}
				style={
					{
						"--scroll-distance": isOverflowing ? `-${scrollDistance}px` : undefined,
						"--scroll-duration": `${scrollDuration}s`
					} as React.CSSProperties
				}
			>
				{title}
			</span>
		</span>
	);
}

/** Draws again every few seconds while `on`, for what is told to the minute. */
function useMinutes(on: boolean) {
	const [, draw] = useReducer((times: number) => times + 1, 0);
	useEffect(() => {
		if (!on) return;
		const timer = setInterval(draw, 5000);
		return () => clearInterval(timer);
	}, [on]);
}

/** What is left of something long. */
export function TimeLeft({ media }: { media: MediaNow }) {
	useMinutes(media.is_playing);
	const left = (media.duration_ms ?? 0) - positionNow(media);
	return (
		<span className="cmp-left">
			{t("surfaces4c.media.remaining", { time: formatDuration(left / 1000) })}
		</span>
	);
}

/** When the music pauses by itself: to choose it, or to call it off. */
export function SleepRow({ media, onChosen }: { media: MediaNow; onChosen: () => void }) {
	const sleep = useSyncExternalStore(sleepTimer.subscribe, sleepTimer.get);
	useMinutes(sleep?.endsAt != null);
	return (
		<div
			className="cmp-row cmp-row-controls cmp-sleep"
			role="group"
			aria-label={t("surfaces4c.media.sleep.title")}
			onClick={(e) => e.stopPropagation()}
		>
			{sleep ? (
				<>
					<span className="cmp-sleep-note">
						{sleep.endsAt === null
							? t("surfaces4c.media.sleep.atEnd")
							: t("surfaces4c.media.sleep.left", {
									time: formatDuration((sleep.endsAt - Date.now()) / 1000)
								})}
					</span>
					<button
						type="button"
						className="cmp-sleep-choice"
						aria-label={t("surfaces4c.media.sleep.cancel")}
						onClick={sleepTimer.cancel}
					>
						{t("common.cancel")}
					</button>
				</>
			) : (
				SLEEP_CHOICES.map((choice) => (
					<button
						key={choice}
						type="button"
						className="cmp-sleep-choice"
						onClick={() => {
							sleepTimer.set(choice, media);
							onChosen();
						}}
					>
						{choice === "track" ? t("surfaces4c.media.sleep.track") : formatDuration(choice * 60)}
					</button>
				))
			)}
		</div>
	);
}

/** A jump, in milliseconds: back if it is negative. */
export function SkipButton({ by, onSkip }: { by: number; onSkip: (by: number) => void }) {
	const label = t(by < 0 ? "surfaces4c.media.back" : "surfaces4c.media.forward");
	const Arrow = by < 0 ? RotateCcw : RotateCw;
	return (
		<m.button
			className="cmp-btn cmp-skip"
			onClick={(e) => {
				e.stopPropagation();
				onSkip(by);
			}}
			whileTap={{ scale: 0.9 }}
			aria-label={label}
			title={label}
		>
			<Arrow size={24} strokeWidth={1.8} aria-hidden="true" />
			<span aria-hidden="true">{Math.abs(by) / 1000}</span>
		</m.button>
	);
}

export function CompactMediaPlayer({
	mediaInfo,
	albumArtUrl,
	albumArtKey,
	sourceAppIcon,
	isPlaying,
	visualizerEnabled,
	volume,
	volumeExpanded,
	onVolumeExpandedChange,
	onTogglePlayPause,
	onVolumeChange,
	prevFront,
	prevBack,
	nextFront,
	nextBack,
	onAnimatePrev,
	onAnimateNext,
	onOpenSource,
	onChooseOutput,
	lyrics
}: CompactMediaPlayerProps) {
	useTranslation();
	const sleep = useSyncExternalStore(sleepTimer.subscribe, sleepTimer.get);
	const [choosingSleep, setChoosingSleep] = useState(false);

	// Where a jump went, until Windows tells it: the next one starts from there.
	const [jump, setJump] = useState<Pick<MediaNow, "position_ms" | "position_updated_at">>({});
	useEffect(() => setJump({}), [mediaInfo.position_ms, mediaInfo.position_updated_at]);
	const media = { ...mediaInfo, ...jump, is_playing: isPlaying };
	const long = isLong(media);
	const canSkip = long && mediaInfo.seek_enabled;
	const skip = (by: number) => {
		const positionMs = skipTarget(media, by);
		setJump({ position_ms: positionMs, position_updated_at: Date.now() });
		invoke("media_seek", { positionMs }).catch(() => setJump({}));
	};

	return (
		<div className="cmp">
			{/* Row 1: Album art + Title/Artist + Visualizer */}
			<div className="cmp-row cmp-row-info">
				<button
					type="button"
					className="cmp-art media-source-btn"
					disabled={!onOpenSource}
					aria-label={t("notch.music.openSourceApp")}
					title={t("notch.music.openSourceApp")}
					onClick={(e) => {
						e.stopPropagation();
						onOpenSource?.();
					}}
				>
					<AnimatePresence mode="wait" initial={false}>
						{albumArtUrl ? (
							<m.img
								key={`art-${albumArtKey}`}
								src={albumArtUrl}
								alt={t("notch.music.artAlt")}
								draggable={false}
								initial={{ rotateY: 90, opacity: 0 }}
								animate={{ rotateY: 0, opacity: 1 }}
								exit={{ rotateY: -90, opacity: 0 }}
								transition={{ duration: 0.3, ease: "easeInOut" }}
							/>
						) : (
							<m.div
								key="placeholder"
								className="cmp-art-placeholder"
								initial={{ rotateY: 90, opacity: 0 }}
								animate={{ rotateY: 0, opacity: 1 }}
								exit={{ rotateY: -90, opacity: 0 }}
								transition={{ duration: 0.3, ease: "easeInOut" }}
							>
								{sourceAppIcon ? (
									<img src={sourceAppIcon} alt="" className="media-source-logo" draggable={false} />
								) : (
									<MusicNoteIcon size={22} />
								)}
							</m.div>
						)}
					</AnimatePresence>
				</button>
				<button
					type="button"
					className="cmp-track media-source-btn"
					disabled={!onOpenSource}
					title={t("notch.music.openSourceApp")}
					onClick={(e) => {
						e.stopPropagation();
						onOpenSource?.();
					}}
				>
					<TitleMarquee title={mediaInfo.title} />
					<span className="cmp-byline">
						<span className="cmp-artist">{mediaInfo.artist}</span>
						{long && <TimeLeft media={media} />}
					</span>
					{lyrics}
					<span className="sr-only">{t("notch.music.openSourceApp")}</span>
				</button>
				<div className="cmp-aside">
					{visualizerEnabled && (
						<div className="cmp-visualizer">
							<Visualizer isPlaying={isPlaying} bars={5} height={16} />
						</div>
					)}
					<m.button
						className="cmp-btn cmp-btn-side cmp-sleep-button"
						onClick={(e) => {
							e.stopPropagation();
							setChoosingSleep(!choosingSleep);
						}}
						whileTap={{ scale: 0.9 }}
						aria-label={t("surfaces4c.media.sleep.title")}
						aria-pressed={sleep !== null}
						aria-expanded={choosingSleep}
						title={t("surfaces4c.media.sleep.title")}
					>
						<Moon size={15} aria-hidden="true" />
					</m.button>
				</div>
			</div>

			{/* Row 2: Progress bar */}
			<MediaSeekBar mediaInfo={media} isPlaying={isPlaying} />

			{/* Row 3: Controls */}
			{choosingSleep ? (
				<SleepRow media={media} onChosen={() => setChoosingSleep(false)} />
			) : (
				<div className="cmp-row cmp-row-controls">
					<m.button
						className="cmp-btn cmp-btn-side"
						onClick={(e) => {
							e.stopPropagation();
							onVolumeExpandedChange(!volumeExpanded);
						}}
						whileTap={{ scale: 0.9 }}
						title={t("notch.music.volume")}
					>
						<SpeakerIcon size={22} muted={volume === 0} />
					</m.button>

					<div className="cmp-main-controls">
						<m.button
							className="cmp-btn"
							onClick={(e) => {
								e.stopPropagation();
								onAnimatePrev();
							}}
							whileTap={{ scale: 0.9 }}
						>
							<div className="cmp-slide-wrap">
								<m.div animate={prevBack} className="cmp-slide-layer">
									<SkipBackIcon size={30} />
								</m.div>
								<m.div animate={prevFront} className="cmp-slide-layer">
									<SkipBackIcon size={30} />
								</m.div>
							</div>
						</m.button>

						{canSkip && <SkipButton by={SKIP_BACK_MS} onSkip={skip} />}

						<m.button
							className="cmp-btn cmp-play"
							onClick={(e) => {
								e.stopPropagation();
								onTogglePlayPause();
							}}
							whileTap={{ scale: 0.95 }}
						>
							<AnimatePresence mode="wait" initial={false}>
								<m.div
									key={isPlaying ? "pause" : "play"}
									initial={{ opacity: 0, scale: 0.7 }}
									animate={{ opacity: 1, scale: 1 }}
									exit={{ opacity: 0, scale: 0.7 }}
									transition={{ duration: 0.12 }}
									style={{ display: "flex", alignItems: "center", justifyContent: "center" }}
								>
									{isPlaying ? <PauseIcon size={26} /> : <PlayIcon size={26} />}
								</m.div>
							</AnimatePresence>
						</m.button>

						{canSkip && <SkipButton by={SKIP_FORWARD_MS} onSkip={skip} />}

						<m.button
							className="cmp-btn"
							onClick={(e) => {
								e.stopPropagation();
								onAnimateNext();
							}}
							whileTap={{ scale: 0.9 }}
						>
							<div className="cmp-slide-wrap">
								<m.div animate={nextBack} className="cmp-slide-layer">
									<SkipForwardIcon size={30} />
								</m.div>
								<m.div animate={nextFront} className="cmp-slide-layer">
									<SkipForwardIcon size={30} />
								</m.div>
							</div>
						</m.button>
					</div>

					<m.button
						className="cmp-btn cmp-btn-side"
						onClick={(e) => {
							e.stopPropagation();
							onChooseOutput();
						}}
						whileTap={{ scale: 0.9 }}
						title={t("notch.music.audioOutput")}
					>
						<HeadphonesIcon size={22} />
					</m.button>
				</div>
			)}

			{/* Volume expansion */}
			<AnimatePresence>
				{volumeExpanded && (
					<m.div
						className="cmp-expand"
						initial={{ height: 0, opacity: 0 }}
						animate={{ height: 36, opacity: 1 }}
						exit={{ height: 0, opacity: 0 }}
						transition={{ type: "spring", stiffness: 500, damping: 30 }}
					>
						<div className="cmp-volume-row">
							<VolumeLowIcon size={12} style={{ opacity: 0.5, flexShrink: 0 }} />
							<div className="cmp-volume-track">
								<div className="cmp-volume-fill" style={{ transform: `scaleX(${volume})` }} />
								<input
									type="range"
									className="cmp-volume-slider"
									min={0}
									max={1}
									step={0.01}
									value={volume}
									onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
									onClick={(e) => e.stopPropagation()}
								/>
							</div>
							<VolumeHighIcon size={14} style={{ opacity: 0.5, flexShrink: 0 }} />
						</div>
					</m.div>
				)}
			</AnimatePresence>
		</div>
	);
}
