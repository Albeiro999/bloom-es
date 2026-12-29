import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { m, useIsPresent, useReducedMotion } from "framer-motion";
import { Activity, Bot, Download, Gamepad2, Video } from "lucide-react";
import { getFormatLocale, t, tCount, useTranslation } from "../i18n";
import type { LiveActivityAction, LiveActivityItem } from "./LiveActivityPill.data";
import "./LiveActivityPill.css";

const ICONS = { obs: Video, steam: Gamepad2, qbittorrent: Download, agent: Bot, api: Activity };

const percent = (value: number) => value.toLocaleString(getFormatLocale(), { style: "percent" });
/** Waiting with nothing to answer is only being on hold: a recording that is paused. */
const stateOf = ({ state, actions }: LiveActivityItem) =>
	t(`platform6b.live.state.${state === "waiting" && !actions ? "paused" : state}`);
/** The answers to an agent, that the backend sends in English. */
const ANSWERS = ["allow", "deny", "terminal"];
const labelOf = ({ id, label }: LiveActivityAction) =>
	ANSWERS.includes(id) ? t(`platform6b.live.actions.${id}`) : label;
const accentStyle = (accent?: string) =>
	accent ? ({ "--live-accent": accent } as CSSProperties) : undefined;

function Card({
	item,
	onRespond
}: {
	item: LiveActivityItem;
	onRespond: (id: string, actionId: string) => Promise<void>;
}) {
	const [sending, setSending] = useState(false);
	const [failed, setFailed] = useState(false);
	const respond = async (actionId: string) => {
		setSending(true);
		setFailed(false);
		try {
			await onRespond(item.id, actionId);
		} catch {
			setFailed(true);
		} finally {
			setSending(false);
		}
	};
	return (
		<li className={`live-card state-${item.state}`} style={accentStyle(item.accent)}>
			<div className="live-card-head">
				<span className="live-card-title">{item.title}</span>
				<span className="live-card-state">{stateOf(item)}</span>
			</div>
			{item.subtitle && <span className="live-card-subtitle">{item.subtitle}</span>}
			{item.progress !== undefined && (
				<div
					className="live-bar"
					role="progressbar"
					aria-label={item.title}
					aria-valuemin={0}
					aria-valuemax={100}
					aria-valuenow={Math.round(item.progress * 100)}
					aria-valuetext={percent(item.progress)}
				>
					<div style={{ transform: `scaleX(${item.progress})` }} />
				</div>
			)}
			{item.actions && (
				<div className="live-actions">
					{item.actions.map((action) => (
						<button
							key={action.id}
							type="button"
							disabled={sending}
							onClick={(event) => {
								event.stopPropagation();
								void respond(action.id);
							}}
						>
							{labelOf(action)}
						</button>
					))}
				</div>
			)}
			{failed && (
				<span className="live-failed" role="alert">
					{t("platform6b.live.failed")}
				</span>
			)}
		</li>
	);
}

export interface LiveActivityPillProps {
	items: readonly LiveActivityItem[];
	expanded?: boolean;
	onToggle?: () => void;
	onRespond: (id: string, actionId: string) => Promise<void>;
	onWidthChange?: (width: number) => void;
}

export function LiveActivityPill({
	items,
	expanded = false,
	onToggle,
	onRespond,
	onWidthChange
}: LiveActivityPillProps) {
	useTranslation();
	const isPresent = useIsPresent();
	const reducedMotion = useReducedMotion();
	const containerRef = useRef<HTMLDivElement>(null);
	const first = items[0];
	const count = items.length;
	const state = first ? stateOf(first) : "";
	const meta = first?.progress !== undefined ? percent(first.progress) : state;
	useLayoutEffect(() => {
		const container = containerRef.current;
		if (!container || !onWidthChange) return;
		const control = container.querySelector<HTMLElement>(".live-toggle");
		const title = container.querySelector<HTMLElement>(".live-title");
		const side = container.querySelector<HTMLElement>(".live-meta");
		if (!control || !title || !side) return;
		// 16px of padding at each end, 8px after the icon and 16px before the side text.
		const measure = () => {
			const width = 56 + control.offsetWidth + title.scrollWidth + side.offsetWidth;
			onWidthChange(Math.min(380, Math.max(220, Math.ceil(width))));
		};
		const observer = new ResizeObserver(measure);
		for (const element of [control, title, side]) observer.observe(element);
		measure();
		return () => observer.disconnect();
		// The texts too: a cut title can change without changing its box.
	}, [onWidthChange, first?.title, meta, count, expanded]);
	if (!first) return null;
	const Icon = ICONS[first.source];
	const toggleLabel = expanded ? t("platform6b.live.hide") : tCount("platform6b.live.show", count);
	const control = (
		<>
			<Icon size={16} aria-hidden="true" />
			{(first.state === "live" || first.state === "recording") && (
				<span className="live-dot" aria-hidden="true" />
			)}
			{count > 1 && !expanded && (
				<span className="live-count" aria-hidden="true">
					{count}
				</span>
			)}
		</>
	);
	return (
		<m.div
			ref={containerRef}
			className={`live-pill state-${first.state}`}
			style={{ pointerEvents: isPresent ? "auto" : "none" }}
			initial={{ opacity: 0 }}
			animate={{ opacity: 1 }}
			exit={{ opacity: 0 }}
			transition={{ duration: reducedMotion ? 0 : 0.15 }}
		>
			<div className="live-compact" style={accentStyle(first.accent)}>
				{onToggle ? (
					<button
						type="button"
						className="live-toggle"
						aria-expanded={expanded}
						aria-label={toggleLabel}
						title={toggleLabel}
						onClick={(event) => {
							event.stopPropagation();
							onToggle();
						}}
					>
						{control}
					</button>
				) : (
					<span className="live-toggle is-static" aria-hidden="true">
						{control}
					</span>
				)}
				<span className="live-title" aria-hidden="true">
					{first.title}
				</span>
				<span className="live-meta">{meta}</span>
				{/* Without the percentage, or every step of it would be read out. */}
				<span className="live-announce" role="status">
					{`${first.title}, ${state}`}
				</span>
				{first.progress !== undefined && (
					<div className="live-bar" aria-hidden="true">
						<div style={{ transform: `scaleX(${first.progress})` }} />
					</div>
				)}
			</div>
			{expanded && (
				<div
					className="live-list"
					role="group"
					aria-label={t("platform6b.live.list")}
					onClick={(event) => event.stopPropagation()}
					onWheel={(event) => event.stopPropagation()}
				>
					<ul>
						{items.map((item) => (
							<Card key={item.id} item={item} onRespond={onRespond} />
						))}
					</ul>
				</div>
			)}
		</m.div>
	);
}
