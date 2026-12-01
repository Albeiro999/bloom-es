import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { t } from "../i18n";
import "./FolderStack.css";

interface FolderEntry {
	name: string;
	path: string;
	is_dir: boolean;
	icon: string | null;
}

const MAX_ITEMS = 20;
const FAN_MAX = 8;
const MARGIN = 8;

interface FolderStackProps {
	containerRef: React.RefObject<HTMLDivElement | null>;
	/** Path of the dock extra; the backend only lists folders the Dock shows. */
	folderPath: string;
	/** Horizontal center of the folder icon, in visual (window) pixels. */
	anchorX: number;
	/** Distance from the window's bottom edge to the popup, in visual pixels. */
	bottom: number;
	scale: number;
	mono: boolean;
	onClose: () => void;
	onError: (error: unknown) => void;
	/** Called after the popup is placed, so the Dock can refresh its click region. */
	onLayout: () => void;
}

export function FolderStack({
	containerRef,
	folderPath,
	anchorX,
	bottom,
	scale,
	mono,
	onClose,
	onError,
	onLayout
}: FolderStackProps) {
	const [entries, setEntries] = useState<FolderEntry[] | null>(null);
	const [failed, setFailed] = useState(false);
	const [left, setLeft] = useState<number | null>(null);
	const onCloseRef = useRef(onClose);
	const onLayoutRef = useRef(onLayout);
	onCloseRef.current = onClose;
	onLayoutRef.current = onLayout;

	useEffect(() => {
		let disposed = false;
		setEntries(null);
		setFailed(false);
		invoke<FolderEntry[]>("list_folder_entries", { path: folderPath, limit: MAX_ITEMS })
			.then((list) => {
				if (!disposed) setEntries(list);
			})
			.catch(() => {
				if (!disposed) setFailed(true);
			});
		return () => {
			disposed = true;
		};
	}, [folderPath]);

	// Centered over the icon, kept inside the screen. The element's CSS zoom
	// scales left/bottom, so visual pixels are divided by the scale below.
	useLayoutEffect(() => {
		const el = containerRef.current;
		if (!el) return;
		const width = el.getBoundingClientRect().width;
		setLeft(Math.max(MARGIN, Math.min(anchorX - width / 2, window.innerWidth - width - MARGIN)));
		onLayoutRef.current();
	}, [entries, failed, anchorX, scale]);

	useEffect(() => {
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") onCloseRef.current();
		};
		// Presses on a dock extra are handled by its own click (toggle / switch).
		const onMouseDown = (e: MouseEvent) => {
			const target = e.target as Element | null;
			if (containerRef.current?.contains(target as Node)) return;
			if (target?.closest?.("[data-extra-id]")) return;
			onCloseRef.current();
		};
		window.addEventListener("keydown", onKeyDown);
		window.addEventListener("mousedown", onMouseDown);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("mousedown", onMouseDown);
		};
	}, []);

	const openPath = (path: string) => {
		onClose();
		invoke("open_dock_extra", { kind: "custom", path }).catch(onError);
	};

	const fan = !!entries && entries.length > 0 && entries.length <= FAN_MAX;
	const maxHeight = Math.max(96, (window.innerHeight - bottom - MARGIN) / scale);

	return (
		<div
			ref={containerRef}
			className={`folder-stack ${mono ? "folder-stack-mono" : ""}`}
			style={{
				left: (left ?? 0) / scale,
				bottom: bottom / scale,
				maxHeight,
				visibility: left === null ? "hidden" : "visible",
				zoom: scale
			}}
			onClick={(e) => e.stopPropagation()}
		>
			{failed ? (
				<div className="folder-stack-message">{t("ui.dock.folderError")}</div>
			) : !entries ? (
				<div className="folder-stack-message">{t("ui.dock.folderLoading")}</div>
			) : entries.length === 0 ? (
				<div className="folder-stack-message">{t("ui.dock.folderEmpty")}</div>
			) : (
				<div className={fan ? "folder-stack-fan" : "folder-stack-grid"}>
					{entries.map((entry, index) => (
						<button
							type="button"
							key={entry.path}
							className="folder-stack-item"
							title={entry.name}
							onClick={() => openPath(entry.path)}
							style={fan ? { marginLeft: Math.round(index * index * 1.5) } : undefined}
						>
							{entry.icon ? (
								<img
									className="folder-stack-icon"
									src={entry.icon}
									alt=""
									draggable={false}
								/>
							) : (
								<div className="folder-stack-icon folder-stack-fallback">
									{entry.name.charAt(0)}
								</div>
							)}
							<span className="folder-stack-name">{entry.name}</span>
						</button>
					))}
				</div>
			)}
			<div className="folder-stack-divider" />
			<button type="button" className="folder-stack-footer" onClick={() => openPath(folderPath)}>
				{t("ui.dock.openInExplorer")}
			</button>
		</div>
	);
}
