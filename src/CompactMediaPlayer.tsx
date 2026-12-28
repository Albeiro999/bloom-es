import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence, useAnimation } from "framer-motion";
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
							<motion.img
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
							<motion.div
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
							</motion.div>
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
					<span className="cmp-artist">{mediaInfo.artist}</span>
					{lyrics}
					<span className="sr-only">{t("notch.music.openSourceApp")}</span>
				</button>
				{visualizerEnabled && (
					<div className="cmp-visualizer">
						<Visualizer isPlaying={isPlaying} bars={5} height={16} />
					</div>
				)}
			</div>

			{/* Row 2: Progress bar */}
			<MediaSeekBar mediaInfo={mediaInfo} isPlaying={isPlaying} />

			{/* Row 3: Controls */}
			<div className="cmp-row cmp-row-controls">
				<motion.button
					className="cmp-btn cmp-btn-side"
					onClick={(e) => {
						e.stopPropagation();
						onVolumeExpandedChange(!volumeExpanded);
					}}
					whileTap={{ scale: 0.9 }}
					title={t("notch.music.volume")}
				>
					<SpeakerIcon size={22} muted={volume === 0} />
				</motion.button>

				<div className="cmp-main-controls">
					<motion.button
						className="cmp-btn"
						onClick={(e) => {
							e.stopPropagation();
							onAnimatePrev();
						}}
						whileTap={{ scale: 0.9 }}
					>
						<div className="cmp-slide-wrap">
							<motion.div animate={prevBack} className="cmp-slide-layer">
								<SkipBackIcon size={30} />
							</motion.div>
							<motion.div animate={prevFront} className="cmp-slide-layer">
								<SkipBackIcon size={30} />
							</motion.div>
						</div>
					</motion.button>

					<motion.button
						className="cmp-btn cmp-play"
						onClick={(e) => {
							e.stopPropagation();
							onTogglePlayPause();
						}}
						whileTap={{ scale: 0.95 }}
					>
						<AnimatePresence mode="wait" initial={false}>
							<motion.div
								key={isPlaying ? "pause" : "play"}
								initial={{ opacity: 0, scale: 0.7 }}
								animate={{ opacity: 1, scale: 1 }}
								exit={{ opacity: 0, scale: 0.7 }}
								transition={{ duration: 0.12 }}
								style={{ display: "flex", alignItems: "center", justifyContent: "center" }}
							>
								{isPlaying ? <PauseIcon size={26} /> : <PlayIcon size={26} />}
							</motion.div>
						</AnimatePresence>
					</motion.button>

					<motion.button
						className="cmp-btn"
						onClick={(e) => {
							e.stopPropagation();
							onAnimateNext();
						}}
						whileTap={{ scale: 0.9 }}
					>
						<div className="cmp-slide-wrap">
							<motion.div animate={nextBack} className="cmp-slide-layer">
								<SkipForwardIcon size={30} />
							</motion.div>
							<motion.div animate={nextFront} className="cmp-slide-layer">
								<SkipForwardIcon size={30} />
							</motion.div>
						</div>
					</motion.button>
				</div>

				<motion.button
					className="cmp-btn cmp-btn-side"
					onClick={(e) => {
						e.stopPropagation();
						onChooseOutput();
					}}
					whileTap={{ scale: 0.9 }}
					title={t("notch.music.audioOutput")}
				>
					<HeadphonesIcon size={22} />
				</motion.button>
			</div>

			{/* Volume expansion */}
			<AnimatePresence>
				{volumeExpanded && (
					<motion.div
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
					</motion.div>
				)}
			</AnimatePresence>
		</div>
	);
}
