import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type CSSProperties,
	type MouseEvent as ReactMouseEvent,
	type ReactNode
} from "react";
import { invoke } from "@tauri-apps/api/core";
import { AnimatePresence, m, useIsPresent } from "framer-motion";
import { Copy, File, Folder, FolderSearch, LayoutGrid, SquareArrowOutUpRight } from "lucide-react";
import { layoutRect, menuInputRect, popupPlace, type DockSide } from "../dockGeometry";
import { stepGrid, stepIndex } from "../dockMenuNav";
import { t, useTranslation } from "../i18n";
import type { RegionRect } from "../windowRegion";
import { DockMenu, type DockMenuItem } from "./DockMenu";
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
/** The line that says there may be more files. */
const NEWEST_HEIGHT = 22;
const MARGIN = 8;
/** Room a file's menu needs over the pointer; with less, it hangs below. */
const MENU_ROOM = 150;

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
	/** With the bar at a side of the screen it opens beside the icon (see PopupAnchor). */
	side: DockSide;
	anchorY: number;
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
	bottom: overBar,
	side,
	anchorY,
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
	const [{ width, height }, setSize] = useState({ width: 0, height: 0 });
	/** The menu of a file, at the pointer. */
	const [menu, setMenu] = useState<{
		entry: FolderEntry;
		button: HTMLElement;
		x: number;
		y: number;
	} | null>(null);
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

	const beside = side !== "bottom";
	const room = window.innerHeight - (beside ? MARGIN : overBar) - MARGIN;
	const count = group ? group.apps.length : (entries?.length ?? 0);
	// The fan grows upwards from the bar: beside it, it is always the grid.
	const grid = !!group || beside || count > Math.min(FAN_MAX, Math.floor(room / FAN_STEP) - 1);
	// A fifth column when four would have to be scrolled.
	const full = !group && count >= MAX_ITEMS;
	const rest = GRID_REST + (group ? NAME_HEIGHT : 0) + (full ? NEWEST_HEIGHT : 0);
	const wide = count > 4 * Math.floor((room - rest) / GRID_STEP) ? 5 : 4;
	const columns = group ? Math.max(2, Math.min(wide, count)) : wide;

	// The fan starts with its first icon right over the folder's; the grid is
	// centered on it. Both stay inside the window.
	const { left, bottom } = popupPlace(
		{ x: grid ? anchorX : anchorX - 19 + width / 2, bottom: overBar, y: anchorY },
		side,
		{ width, height },
		{ width: window.innerWidth, height: window.innerHeight }
	);
	useLayoutEffect(() => {
		const { offsetWidth, offsetHeight } = rootRef.current!;
		setSize({ width: offsetWidth, height: offsetHeight });
	}, [entries, failed, count]);

	useLayoutEffect(() => {
		if (width) onLayout(layoutRect(rootRef.current!));
	}, [entries, failed, left, bottom, width, count]);

	useEffect(() => {
		if (present) return borrowKeyboard(() => rootRef.current?.focus());
		// A press outside closes it before the name loses the focus.
		rename();
	}, [present]);

	useEffect(() => {
		// An open menu has the keys and closes by itself.
		if (!present || menu) return;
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
			if (
				target?.closest?.(
					".folder-stack button, .folder-stack-grid, [data-extra-id], [data-group-id]"
				)
			)
				return;
			onCloseRef.current();
		};
		window.addEventListener("keydown", onKeyDown);
		window.addEventListener("mousedown", onMouseDown);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("mousedown", onMouseDown);
		};
	}, [present, grid, columns, menu]);

	const openPath = (path: string) => {
		onClose();
		if (group) return group.onOpen(path);
		invoke("open_dock_extra", { kind: "custom", path }).catch(onError);
	};

	const openMenu = (e: ReactMouseEvent<HTMLElement>, entry: FolderEntry) => {
		e.preventDefault();
		e.stopPropagation();
		setMenu({ entry, button: e.currentTarget, x: e.clientX, y: e.clientY });
	};
	const closeMenu = () => setMenu(null);
	const menuRows = ({ path }: FolderEntry): DockMenuItem[][] => [
		[
			{
				id: "copy",
				label: t("searchPro.do.copyPath"),
				icon: Copy,
				run: () => void navigator.clipboard.writeText(path).catch(onError)
			},
			{
				id: "reveal",
				label: t("notch.search.reveal"),
				icon: FolderSearch,
				run: () => {
					onClose();
					invoke("reveal_path", { path }).catch(onError);
				}
			}
		],
		[{ id: "open", label: t("ui.dock.open"), icon: File, run: () => openPath(path) }]
	];

	const item = (
		path: string,
		name: string,
		icon: ReactNode,
		i: number,
		className = "",
		entry?: FolderEntry
	) => (
		<button
			type="button"
			key={path}
			className={`folder-stack-item ${className}`}
			title={name}
			onClick={() => openPath(path)}
			onContextMenu={entry && ((e) => openMenu(e, entry))}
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
	const stack = (
		<m.div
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
							i,
							"",
							entry
						)
					)}
				</div>
			)}
			{full && (
				<div className="folder-stack-newest">{t("wire3c.dock.newest", { max: MAX_ITEMS })}</div>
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
		</m.div>
	);
	return (
		<>
			{stack}
			{/* Beside it: inside, its blur would be the box a fixed menu is placed in. */}
			<AnimatePresence
				onExitComplete={() => rootRef.current && onLayout(layoutRect(rootRef.current))}
			>
				{menu && present && (
					<DockMenu
						key={`${menu.entry.path}:${menu.x}:${menu.y}`}
						label={menu.entry.name}
						x={menu.x}
						{...(menu.y > MENU_ROOM
							? { bottom: window.innerHeight - menu.y + 4 }
							: { top: menu.y + 4 })}
						groups={menuRows(menu.entry)}
						// The stack already has it: it only comes and goes between the two.
						borrowKeyboard={(focus) => {
							focus();
							return () => menu.button.focus();
						}}
						onClose={closeMenu}
						onLayout={(rect) => onLayout(menuInputRect(layoutRect(rootRef.current!), rect))}
					/>
				)}
			</AnimatePresence>
		</>
	);
}
