import { m, useIsPresent } from "framer-motion";
import { Maximize, MonitorUp, PanelLeft, PanelRight, X } from "lucide-react";
import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type CSSProperties,
	type ReactNode
} from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { shiftInside, type DockSide } from "../dockGeometry";
import { useFlag } from "../hooks/useFlag";
import { t, useTranslation } from "../i18n";
import "./DockPreview.css";

export interface PreviewWindow {
	hwnd: number;
	title: string;
	/** Null when Windows has no picture of it: minimized since before Bloom started, for example. */
	image: string | null;
}

/** Where snap_window can put a window. */
export type SnapPreset = "left" | "right" | "maximize" | "next-monitor";

const SNAPS = [
	["left", PanelLeft],
	["right", PanelRight],
	["maximize", Maximize],
	["next-monitor", MonitorUp]
] as const;

const snapLabel = (preset: SnapPreset) =>
	preset === "left"
		? t("wire3c.dock.snapLeft")
		: preset === "right"
			? t("wire3c.dock.snapRight")
			: preset === "maximize"
				? t("wire3c.dock.maximize")
				: t("wire3c.dock.nextMonitor");

interface DockPreviewProps {
	windows: PreviewWindow[];
	/** Where the bar is: at a side of the screen the cards go beside the icon, in a column. */
	side: DockSide;
	/** The program's name, for a window without a title. */
	name: string;
	/** The program's icon, as the dock draws it. */
	icon: ReactNode;
	onPick: (hwnd: number) => void;
	onClose: (hwnd: number) => void;
	/** The window to show at real size, or none. */
	onPeek: (hwnd: number | null) => void;
	onSnap: (hwnd: number, preset: SnapPreset) => void;
}

/** Time the pointer rests on a card before its window shows at real size. */
const PEEK_MS = 500;

/** A card's picture, with the window live over it where Windows can draw it. */
function PreviewView({
	hwnd,
	live,
	delay,
	children
}: {
	hwnd: number;
	live: boolean;
	/** Until the card stops coming in. */
	delay: number;
	children: ReactNode;
}) {
	const ref = useRef<HTMLDivElement>(null);
	const place = useRef(() => {});

	useEffect(() => {
		if (!live) return;
		const view = ref.current!;
		const panel = view.closest<HTMLElement>(".dock-preview-panel")!;
		let disposed = false;
		let thumbId: number | null = null;
		let sent = "";
		const measure = () => {
			const { x, y, width, height, top, bottom } = view.getBoundingClientRect();
			const clip = panel.getBoundingClientRect();
			return {
				x: Math.round(x),
				y: Math.round(y),
				width: Math.round(width),
				height: Math.round(height),
				// Windows draws it over everything: hidden when scrolled out of the panel.
				opacity: top >= clip.top - 1 && bottom <= clip.bottom + 1 ? 255 : 0
			};
		};
		const unregister = (id: number) =>
			void invoke("unregister_live_thumbnail", { thumbId: id }).catch(() => {});
		const update = () => {
			if (thumbId === null) return;
			const box = measure();
			const key = JSON.stringify(box);
			if (key === sent) return;
			sent = key;
			invoke("update_live_thumbnail", { thumbId, ...box }).catch(() => {});
		};
		const timer = setTimeout(() => {
			if (document.documentElement.dataset.batterySaver) return;
			const { x, y, width, height } = measure();
			invoke<number>("register_live_thumbnail", {
				targetLabel: getCurrentWebviewWindow().label,
				sourceHwnd: hwnd,
				x,
				y,
				width,
				height
			})
				.then((id) => {
					if (disposed) return unregister(id);
					thumbId = id;
					update();
				})
				// Minimized, or not there: the still picture stays.
				.catch(() => {});
		}, delay);
		place.current = update;
		const observer = new ResizeObserver(update);
		observer.observe(view);
		observer.observe(panel);
		panel.addEventListener("scroll", update);
		window.addEventListener("resize", update);
		return () => {
			disposed = true;
			place.current = () => {};
			clearTimeout(timer);
			observer.disconnect();
			panel.removeEventListener("scroll", update);
			window.removeEventListener("resize", update);
			if (thumbId !== null) unregister(thumbId);
		};
	}, [live, hwnd]);

	// It also moves without changing size: centred again, or sliding with its icon.
	useEffect(() => {
		place.current();
		const timer = setTimeout(() => place.current(), 300);
		return () => clearTimeout(timer);
	});

	return (
		<div ref={ref} className="dock-preview-view">
			{children}
		</div>
	);
}

/** The open windows of the program under the pointer, above its icon. */
export function DockPreview({
	windows,
	side,
	name,
	icon,
	onPick,
	onClose,
	onPeek,
	onSnap
}: DockPreviewProps) {
	useTranslation();
	const present = useIsPresent();
	const ref = useRef<HTMLDivElement>(null);
	const [broken, setBroken] = useState<string[]>([]);
	const live = useFlag("bloom-dock-live-preview", true);
	// Not in TypeScript's list yet.
	const oneScreen = (window.screen as { isExtended?: boolean }).isExtended === false;

	const peekTimer = useRef(0);
	const peeked = useRef<number | null>(null);
	const peek = (hwnd: number | null) => {
		clearTimeout(peekTimer.current);
		if (hwnd === null) {
			peeked.current = null;
			return onPeek(null);
		}
		peekTimer.current = window.setTimeout(() => {
			peeked.current = hwnd;
			onPeek(hwnd);
		}, PEEK_MS);
	};
	// Its card is gone, or the whole preview is leaving: no pointer leave says so.
	useEffect(() => {
		const gone = peeked.current !== null && !windows.some(({ hwnd }) => hwnd === peeked.current);
		if (!present || gone) peek(null);
	}, [present, windows]);
	useEffect(() => () => peek(null), []);

	// Centered on the icon, but never past the window's sides. Not a state: the
	// Dock measures it right after this, to let its area be seen and clicked.
	const beside = side !== "bottom";
	useLayoutEffect(() => {
		const centre = `calc(50% + ${shiftInside(ref.current!, beside)}px)`;
		ref.current!.style[beside ? "top" : "left"] = centre;
	}, [windows.length, beside]);

	// It hangs from an icon that can be dragged, and a press here is not a press on
	// the icon. Framer Motion hears it before React does, hence the listener.
	useEffect(() => {
		const root = ref.current!;
		const stop = (e: PointerEvent) => {
			e.stopPropagation();
			// Let go on the icon, the browser would make it a click there.
			const press = new AbortController();
			const { signal } = press;
			const swallow = (click: MouseEvent) => {
				if (!root.contains(click.target as Node)) click.stopPropagation();
			};
			const letGo = () => setTimeout(() => press.abort());
			window.addEventListener("click", swallow, { capture: true, signal });
			window.addEventListener("pointerup", letGo, { signal });
			window.addEventListener("pointercancel", letGo, { signal });
		};
		root.addEventListener("pointerdown", stop);
		return () => root.removeEventListener("pointerdown", stop);
	}, []);

	return (
		<div
			ref={ref}
			className="dock-preview"
			style={{ pointerEvents: present ? undefined : "none" }}
			onClick={(e) => e.stopPropagation()}
			// The middle button here closes a window, it does not open another.
			onMouseDown={(e) => {
				if (e.button === 1) e.preventDefault();
			}}
			onAuxClick={(e) => e.stopPropagation()}
		>
			<m.div
				className="dock-preview-panel"
				initial={{ opacity: 0, ...(beside ? { x: side === "left" ? -6 : 6 } : { y: 6 }) }}
				animate={{ opacity: 1, x: 0, y: 0 }}
				exit={{ opacity: 0, transition: { duration: 0.11 } }}
				transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
			>
				{windows.map(({ hwnd, title, image }, i) => {
					const label = title || name;
					const picture = !!image && !broken.includes(image);
					return (
						<div
							key={hwnd}
							className={`dock-preview-card${picture ? "" : " is-blind"}`}
							style={{ "--i": i } as CSSProperties}
							onClick={() => {
								peek(null);
								onPick(hwnd);
							}}
							onAuxClick={(e) => {
								if (e.button !== 1) return;
								e.stopPropagation();
								onClose(hwnd);
							}}
							onMouseEnter={() => peek(hwnd)}
							onMouseLeave={() => peek(null)}
						>
							<div className="dock-preview-head">
								<span className="dock-preview-icon">{icon}</span>
								<span className="dock-preview-title" title={label}>
									{label}
								</span>
								{/* Not over the picture: Windows draws the live one on top of everything. */}
								<span className="dock-preview-snap">
									{SNAPS.map(([preset, Icon]) =>
										preset === "next-monitor" && oneScreen ? null : (
											<button
												key={preset}
												type="button"
												aria-label={snapLabel(preset)}
												title={snapLabel(preset)}
												onClick={(e) => {
													e.stopPropagation();
													peek(null);
													onSnap(hwnd, preset);
												}}
											>
												<Icon size={13} strokeWidth={2} />
											</button>
										)
									)}
								</span>
								<button
									type="button"
									aria-label={t("dock.tooltip.closeWindow")}
									title={t("dock.tooltip.closeWindow")}
									onClick={(e) => {
										e.stopPropagation();
										onClose(hwnd);
									}}
								>
									<X size={13} strokeWidth={2.25} />
								</button>
							</div>
							<PreviewView hwnd={hwnd} live={live && present} delay={220 + i * 35}>
								{picture ? (
									<img
										src={image}
										alt=""
										draggable={false}
										onError={() => setBroken((all) => [...all, image])}
									/>
								) : (
									<span className="dock-preview-icon">{icon}</span>
								)}
							</PreviewView>
						</div>
					);
				})}
			</m.div>
		</div>
	);
}
