import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type CSSProperties,
	type ReactNode
} from "react";
import { invoke } from "@tauri-apps/api/core";
import { motion, useIsPresent } from "framer-motion";
import { File, Folder, LayoutGrid, SquareArrowOutUpRight } from "lucide-react";
import { layoutRect } from "../dockGeometry";
import { stepGrid, stepIndex } from "../dockMenuNav";
import { t, useTranslation } from "../i18n";
import type { RegionRect } from "../windowRegion";
import "./FolderStack.css";

interface FolderEntry {
	name: string;
	path: string;
	is_dir: boolean;
	icon: string | null;
}

const MAX_ITEMS = 20;
const FAN_MAX = 8;
/** Height of a fan item with its gap. */
const FAN_STEP = 42;
/** Height of a grid row with its gap, and of the rest of its card. */
const GRID_STEP = 83.5;
const GRID_REST = 52;
/** The name above the apps of a group. */
const NAME_HEIGHT = 34;
const MARGIN = 8;

/** A group of apps, instead of the files of a folder. */
export interface AppFolder {
	name: string;
	apps: { path: string; name: string; icon: ReactNode }[];
	onOpen: (path: string) => void;
	onOpenAll: () => void;
	onRename: (name: string) => void;
}

interface FolderStackProps {
	/** Path of the dock extra; the backend only lists folders the Dock shows. */
	folderPath?: string;
	group?: AppFolder;
	/** Horizontal center of the folder icon, in window pixels. */
	anchorX: number;
	/** Distance from the window's bottom edge to the popup, in window pixels. */
	bottom: number;
	mono: boolean;
	/** Brings the keyboard to the dock and calls back once it is there; returns what gives it back. */
	borrowKeyboard: (focus: () => void) => () => void;
	onClose: () => void;
	onError: (error: unknown) => void;
	/** The box of the popup once placed, for the dock's click area. */
	onLayout: (rect: RegionRect) => void;
}

/** The newest files of a folder: fanned out from its icon while they are few, in a grid when not.
 * The apps of a group are always in the grid, under its name. */
export function FolderStack({
	folderPath,
	group,
	anchorX,
	bottom,
	mono,
	borrowKeyboard,
	onClose,
	onError,
	onLayout
}: FolderStackProps) {
	useTranslation();
	const present = useIsPresent();
	const rootRef = useRef<HTMLDivElement>(null);
	const [entries, setEntries] = useState<FolderEntry[] | null>(null);
	const [failed, setFailed] = useState(false);
	const [width, setWidth] = useState(0);
	const onCloseRef = useRef(onClose);
	onCloseRef.current = onClose;

	const [name, setName] = useState(group?.name ?? "");
	const rename = () => {
		const next = name.trim();
		if (next && next !== group?.name) group?.onRename(next);
		else setName(group?.name ?? "");
	};

	useEffect(() => {
		if (!folderPath) return;
		let disposed = false;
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

	const room = window.innerHeight - bottom - MARGIN;
	const count = group ? group.apps.length : (entries?.length ?? 0);
	const grid = !!group || count > Math.min(FAN_MAX, Math.floor(room / FAN_STEP) - 1);
	// A fifth column when four would have to be scrolled.
	const rest = GRID_REST + (group ? NAME_HEIGHT : 0);
	const wide = count > 4 * Math.floor((room - rest) / GRID_STEP) ? 5 : 4;
	const columns = group ? Math.max(2, Math.min(wide, count)) : wide;

	// The fan starts with its first icon right over the folder's; the grid is
	// centered on it. Both stay inside the window.
	const left = Math.max(
		MARGIN,
		Math.min(anchorX - (grid ? width / 2 : 19), window.innerWidth - width - MARGIN)
	);
	useLayoutEffect(() => setWidth(rootRef.current!.offsetWidth), [entries, failed, count]);

	useLayoutEffect(() => {
		if (width) onLayout(layoutRect(rootRef.current!));
	}, [entries, failed, left, width, count]);

	useEffect(() => {
		if (present) return borrowKeyboard(() => rootRef.current?.focus());
		// A press outside closes it before the name loses the focus.
		rename();
	}, [present]);

	useEffect(() => {
		if (!present) return;
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") return onCloseRef.current();
			if (e.target instanceof HTMLInputElement) return;
			const buttons = Array.from(rootRef.current?.querySelectorAll("button") ?? []);
			const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
			// The fan grows upwards: its first item is the one at the bottom.
			const upwards: Record<string, string> = { ArrowUp: "ArrowDown", ArrowDown: "ArrowUp" };
			const next = grid
				? stepGrid(e.key, at, buttons.length, columns)
				: stepIndex(upwards[e.key] ?? e.key, at, buttons.length);
			if (next === null) return;
			e.preventDefault();
			buttons[next].focus();
		};
		// Presses on a dock extra are handled by its own click (toggle / switch).
		const onMouseDown = (e: MouseEvent) => {
			const target = e.target as Element | null;
			if (target?.closest?.(".folder-stack button, .folder-stack-grid, [data-extra-id], [data-group-id]")) return;
			onCloseRef.current();
		};
		window.addEventListener("keydown", onKeyDown);
		window.addEventListener("mousedown", onMouseDown);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("mousedown", onMouseDown);
		};
	}, [present, grid, columns]);

	const openPath = (path: string) => {
		onClose();
		if (group) return group.onOpen(path);
		invoke("open_dock_extra", { kind: "custom", path }).catch(onError);
	};

	const item = (path: string, name: string, icon: ReactNode, i: number, className = "") => (
		<button
			type="button"
			key={path}
			className={`folder-stack-item ${className}`}
			title={name}
			onClick={() => openPath(path)}
			// Each step of the fan leans out a little more than the one before.
			style={{ "--i": i, "--lean": `${Math.round(i * i * 1.5)}px` } as CSSProperties}
		>
			{icon}
			<span className="folder-stack-name">{name}</span>
		</button>
	);

	const message = group
		? null
		: failed
		? t("ui.dock.folderError")
		: !entries
			? t("ui.dock.folderLoading")
			: count === 0
				? t("ui.dock.folderEmpty")
				: null;
	return (
		<motion.div
			ref={rootRef}
			className={`folder-stack ${grid ? "folder-stack-grid" : "folder-stack-fan"} ${mono ? "folder-stack-mono" : ""}`}
			tabIndex={-1}
			style={{
				left,
				bottom,
				maxHeight: room,
				pointerEvents: present ? undefined : "none"
			}}
			exit={{ opacity: 0, transition: { duration: 0.11 } }}
			onClick={(e) => e.stopPropagation()}
		>
			{group && (
				<input
					className="folder-stack-title"
					aria-label={t("settings.dock.groupName")}
					value={name}
					maxLength={40}
					spellCheck={false}
					onChange={(e) => setName(e.target.value)}
					onBlur={rename}
					onKeyDown={(e) => {
						if (e.key === "Enter") e.currentTarget.blur();
					}}
				/>
			)}
			{message ? (
				<div
					className={`folder-stack-message${entries || failed ? "" : " is-loading"}`}
					role="status"
				>
					{message}
				</div>
			) : (
				<div className="folder-stack-items" style={{ "--columns": columns } as CSSProperties}>
					{group?.apps.map((app, i) =>
						item(app.path, app.name, <span className="folder-stack-icon">{app.icon}</span>, i)
					)}
					{entries?.map((entry, i) =>
						item(
							entry.path,
							entry.name,
							entry.icon ? (
								<img className="folder-stack-icon" src={entry.icon} alt="" draggable={false} />
							) : (
								<span className="folder-stack-icon">
									{entry.is_dir ? <Folder strokeWidth={1.5} /> : <File strokeWidth={1.5} />}
								</span>
							),
							i
						)
					)}
				</div>
			)}
			{folderPath &&
				item(
					folderPath,
					t("ui.dock.openInExplorer"),
					<SquareArrowOutUpRight size={16} strokeWidth={1.75} />,
					count || 1,
					"is-explorer"
				)}
			{group && (
				<button
					type="button"
					className="folder-stack-item is-explorer"
					onClick={() => {
						onClose();
						group.onOpenAll();
					}}
				>
					<LayoutGrid size={16} strokeWidth={1.75} />
					<span className="folder-stack-name">{t("ui.dock.openAll")}</span>
				</button>
			)}
		</motion.div>
	);
}
