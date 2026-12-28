import { AnimatePresence, m } from "framer-motion";
import { memo, useEffect, useRef, type MouseEvent, type PointerEvent } from "react";
import type { BloomLook } from "../bloomIcons/match";
import type { AppInfo } from "../dockApps";
import { formatBadge } from "../dockBadges";
import { shiftInside } from "../dockGeometry";
import type { BloomIconTone } from "../dockIconStyle";
import { reducedMotion } from "../hooks/useFlip";
import { t, tCount, useTranslation } from "../i18n";
import { BloomBadge } from "./BloomBadge";
import { DockPreview, type PreviewWindow } from "./DockPreview";

// Stable, or Framer Motion would start them again on every draw.
const ENTER = { opacity: 0, scale: 0 };
const ENTERED = { opacity: 1, scale: 1 };
const ENTRY = {
	opacity: { duration: 0.15, delay: 0.15 },
	scale: { type: "spring" as const, stiffness: 400, damping: 25, delay: 0.15 }
};

/** The name of an icon near the end of the bar stays inside the window. */
const keepInside = (name: HTMLElement | null) => {
	if (name) name.style.left = `calc(50% + ${shiftInside(name)}px)`;
};

/** The name of the icon under the pointer. */
export function DockName({ name }: { name: string }) {
	return (
		<div ref={keepInside} className="tooltip">
			{name}
		</div>
	);
}

/** One dot per open window, capped at three. */
function WindowDots({ count, background }: { count: number; background?: boolean }) {
	return (
		<div
			className="window-dots"
			role="img"
			aria-label={
				background ? t("ui.dock.runningInBackground") : tCount("ui.dock.countOpenWindows", count)
			}
		>
			{Array.from({ length: background ? 1 : Math.min(Math.max(count, 1), 3) }, (_, i) => (
				<div key={i} className={`active-indicator${background ? " background-indicator" : ""}`} />
			))}
		</div>
	);
}

/** A program's icon in the chosen style: its image, its Bloom flower or its initial. */
const AppFace = memo(function AppFace({
	name,
	icon,
	bloom,
	look,
	tone,
	spin
}: {
	name: string;
	icon?: string;
	/** Bloom itself: its icon keeps its colors. */
	bloom: boolean;
	/** Its flower, in the Bloom style. */
	look: BloomLook | null;
	tone: BloomIconTone;
	spin?: boolean;
}) {
	if (look) return <BloomBadge look={look} icon={icon} tone={tone} label={name} spin={spin} />;
	if (!icon)
		return (
			<div className="fallback-icon" role="img" aria-label={name}>
				{name[0]}
			</div>
		);
	return (
		<img
			src={icon}
			alt={name}
			className={
				icon === "/bloom-settings-sliders.png"
					? "bloom-settings-icon"
					: bloom
						? "bloom-icon-img"
						: ""
			}
			draggable={false}
		/>
	);
});

/** What an icon asks of the Dock. Always the same object. */
export interface DockItemActions {
	press: (e: PointerEvent<HTMLElement>, app: AppInfo) => void;
	click: (e: MouseEvent<HTMLElement>, app: AppInfo) => void;
	auxClick: (e: MouseEvent, app: AppInfo) => void;
	menu: (e: MouseEvent<HTMLElement>, app: AppInfo) => void;
	hover: (key: string | null) => void;
	pickWindow: (hwnd: number) => void;
	closeWindow: (hwnd: number) => void;
	/** Shows a window at real size, or stops with null. */
	peekWindow: (hwnd: number | null) => void;
}

interface DockAppItemProps {
	app: AppInfo;
	/** Its identity in the Dock. */
	id: string;
	icon?: string;
	bloom: boolean;
	look: BloomLook | null;
	tone: BloomIconTone;
	/** What marks it: in front, about to receive what is dropped… */
	marks: string;
	front: boolean;
	/** Something of its own is open over the bar. */
	raised: boolean;
	launching: boolean;
	/** The pointer rests on it and nothing covers its name. */
	named: boolean;
	/** Its open windows, while they are shown. */
	preview: PreviewWindow[] | null;
	/** Whether it says that it is running. */
	dots: boolean;
	badge: number;
	/** What a screen reader says of it. */
	label: string;
	/** The one of the bar that Tab reaches. */
	tabbable: boolean;
	/** Shown in place of its name, for a moment. */
	note?: string;
	actions: DockItemActions;
}

/** A hop under gravity: slows down on the way up, speeds up on the way down. */
const HOP: Keyframe[] = [
	{ transform: "translateY(0)", easing: "cubic-bezier(0.333, 0.667, 0.667, 1)" },
	{ transform: "translateY(-13px)", easing: "cubic-bezier(0.333, 0, 0.667, 0.333)" },
	{ transform: "translateY(0)" }
];

/** A program of the Dock. Passing over the bar only draws the icons that change. */
export const DockAppItem = memo(function DockAppItem({
	app,
	id,
	icon,
	bloom,
	look,
	tone,
	marks,
	front,
	raised,
	launching,
	named,
	preview,
	dots,
	badge,
	label,
	tabbable,
	note,
	actions
}: DockAppItemProps) {
	useTranslation();
	const iconRef = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (!launching || reducedMotion()) return;
		const icon = iconRef.current!;
		const hop = icon.animate(HOP, { duration: 620, iterations: Infinity });
		return () => {
			// It lands from wherever it was.
			const from = getComputedStyle(icon).transform;
			hop.cancel();
			icon.animate({ transform: [from, getComputedStyle(icon).transform] }, 160);
		};
	}, [launching]);

	const face = (spin?: boolean) => (
		<AppFace name={app.name} icon={icon} bloom={bloom} look={look} tone={tone} spin={spin} />
	);
	return (
		<m.div
			className={`dock-icon-wrapper${marks}${raised ? " is-raised" : ""}`}
			aria-current={front || undefined}
			data-dock-key={id}
			data-dock-nav={id}
			role="button"
			aria-label={label}
			tabIndex={tabbable ? 0 : -1}
			data-dock-pinned={app.is_pinned ? "" : undefined}
			initial={ENTER}
			animate={ENTERED}
			transition={ENTRY}
			onPointerDown={(e) => actions.press(e, app)}
			onContextMenu={(e) => actions.menu(e, app)}
			onMouseEnter={() => actions.hover(id)}
			onMouseLeave={() => actions.hover(null)}
			onMouseDown={(e) => {
				if (e.button === 1) e.preventDefault();
			}}
			onAuxClick={(e) => actions.auxClick(e, app)}
			onClick={(e) => actions.click(e, app)}
		>
			<AnimatePresence>
				{preview && (
					<DockPreview
						windows={preview}
						name={app.name}
						icon={face()}
						onPick={actions.pickWindow}
						onClose={actions.closeWindow}
						onPeek={actions.peekWindow}
					/>
				)}
			</AnimatePresence>
			{(named || note) && <DockName name={note ?? app.name} />}
			<div ref={iconRef} className="dock-icon">
				{face(launching)}
				<AnimatePresence>
					{badge > 0 && (
						<m.span
							className="dock-badge"
							role="img"
							aria-label={tCount("dock.badge.unread", badge)}
							initial={{ opacity: 0, scale: 0.4 }}
							animate={{ opacity: 1, scale: 1 }}
							exit={{ opacity: 0, scale: 0.4, transition: { duration: 0.11 } }}
							transition={{ type: "spring", stiffness: 520, damping: 24 }}
						>
							{formatBadge(badge)}
						</m.span>
					)}
				</AnimatePresence>
			</div>
			{dots && <WindowDots count={app.all_hwnds?.length ?? 1} background={app.is_background} />}
		</m.div>
	);
});
