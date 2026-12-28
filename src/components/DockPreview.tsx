import { motion, useIsPresent } from "framer-motion";
import { X } from "lucide-react";
import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type CSSProperties,
	type ReactNode
} from "react";
import { shiftInside } from "../dockGeometry";
import { t, useTranslation } from "../i18n";
import "./DockPreview.css";

export interface PreviewWindow {
	hwnd: number;
	title: string;
	/** Null when Windows has no picture of it: minimized since before Bloom started, for example. */
	image: string | null;
}

interface DockPreviewProps {
	windows: PreviewWindow[];
	/** The program's name, for a window without a title. */
	name: string;
	/** The program's icon, as the dock draws it. */
	icon: ReactNode;
	onPick: (hwnd: number) => void;
	onClose: (hwnd: number) => void;
}

/** The open windows of the program under the pointer, above its icon. */
export function DockPreview({ windows, name, icon, onPick, onClose }: DockPreviewProps) {
	useTranslation();
	const present = useIsPresent();
	const ref = useRef<HTMLDivElement>(null);
	const [broken, setBroken] = useState<string[]>([]);

	// Centered on the icon, but never past the window's sides. Not a state: the
	// Dock measures it right after this, to let its area be seen and clicked.
	useLayoutEffect(() => {
		ref.current!.style.left = `calc(50% + ${shiftInside(ref.current!)}px)`;
	}, [windows.length]);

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
		>
			<motion.div
				className="dock-preview-panel"
				initial={{ opacity: 0, y: 6 }}
				animate={{ opacity: 1, y: 0 }}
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
							onClick={() => onPick(hwnd)}
						>
							<div className="dock-preview-head">
								<span className="dock-preview-icon">{icon}</span>
								<span className="dock-preview-title" title={label}>
									{label}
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
							<div className="dock-preview-view">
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
							</div>
						</div>
					);
				})}
			</motion.div>
		</div>
	);
}
