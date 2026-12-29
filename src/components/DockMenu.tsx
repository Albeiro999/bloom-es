import { AnimatePresence, m, useIsPresent } from "framer-motion";
import { Check, ChevronRight } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentType } from "react";
import { layoutRect, menuInputRect, popupPlace, type DockSide } from "../dockGeometry";
import { keptRow } from "../dockKeyboard";
import { NOWHERE, menuStep, type MenuPlace } from "../dockMenuNav";
import { flow } from "../i18n";
import type { RegionRect } from "../windowRegion";
import "./DockMenu.css";

export interface DockMenuItem {
	id: string;
	label: string;
	icon: ComponentType<{ size?: number; strokeWidth?: number }>;
	/** How to do the same without the menu ("Middle-click"). */
	hint?: string;
	danger?: boolean;
	/** Written over its group, of which it is the first row. */
	title?: string;
	/** Asked in its place on the first click; the second one runs it. */
	confirm?: string;
	/** Whether it is on, for a row that turns something on, or one of several choices. */
	checked?: boolean;
	run?: () => void;
	/** The rows of its submenu, in groups. */
	items?: DockMenuItem[][];
}

interface DockMenuProps {
	/** What the menu is about, for screen readers. */
	label: string;
	/** Center of the icon it opens from, and distance from the window's bottom, in window pixels. */
	x: number;
	bottom?: number;
	/** Distance from the window's top, for a menu that hangs below its point instead. */
	top?: number;
	/** With the bar at a side of the screen it opens beside the icon (see PopupAnchor). */
	side?: DockSide;
	y?: number;
	groups: DockMenuItem[][];
	/** Brings the keyboard to the dock and calls back once it is there; returns what gives it back. */
	borrowKeyboard: (focus: () => void) => () => void;
	onClose: () => void;
	/** The box of the menu and its open submenu, for the dock's click area. */
	onLayout: (rect: RegionRect) => void;
}

const MARGIN = 8;
/** Time to cross other rows on the way to an open submenu without closing it. */
const CROSSING_MS = 160;
const EASE = [0.16, 1, 0.3, 1] as const;

export function DockMenu({
	label,
	x,
	bottom,
	top: hangsAt,
	side = "bottom",
	y = 0,
	groups,
	borrowKeyboard,
	onClose,
	onLayout
}: DockMenuProps) {
	const id = useId();
	const present = useIsPresent();
	/** The highlighted row, and whether it was already asked for confirmation. */
	const [at, setAt] = useState<MenuPlace & { asked?: boolean }>(NOWHERE);
	/** Moved with the keyboard last: the highlighted row also shows a focus ring. */
	const [keys, setKeys] = useState(false);
	const [{ width, height }, setSize] = useState({ width: 0, height: 0 });
	const [flyout, setFlyout] = useState({ top: 0, toLeft: false });
	const rootRef = useRef<HTMLDivElement>(null);
	const scrollRef = useRef<HTMLDivElement>(null);
	const flyoutRef = useRef<HTMLDivElement>(null);
	const crossing = useRef(0);

	// Over the icon, or beside it, and inside the window.
	const beside = side !== "bottom";
	const { left, bottom: from } = popupPlace(
		{ x, bottom: bottom ?? 0, y },
		side,
		{ width, height },
		{ width: window.innerWidth, height: window.innerHeight }
	);
	const rows = groups.flat();
	// Its rows can change while it is open: a window closes, or a program turns out
	// to have stopped answering. The highlight lets go rather than land on another,
	// and follows its row when others only arrive (the jump list).
	const rowIds = rows.map((row) => row.id).join();
	const shownIds = useRef<string[]>([]);
	useLayoutEffect(() => {
		const before = shownIds.current;
		const after = rows.map((row) => row.id);
		shownIds.current = after;
		const { offsetWidth, offsetHeight } = rootRef.current!;
		setSize({ width: offsetWidth, height: offsetHeight });
		clearTimeout(crossing.current);
		setAt((now) => {
			const row = keptRow(before, after, now.row);
			return row < 0 ? NOWHERE : { ...now, row };
		});
	}, [rowIds]);

	const submenu = at.sub === null ? undefined : rows[at.row]?.items;
	const itemAt = ({ row, sub }: MenuPlace) =>
		sub === null || sub < 0 ? rows[row] : rows[row].items!.flat()[sub];
	const idOf = ({ row, sub }: MenuPlace) =>
		`${id}-${row}${sub === null || sub < 0 ? "" : `-${sub}`}`;

	/** Runs a row, or asks first. The second click of a double click and a key held
	 * down (`again`) confirm nothing. */
	const pick = (place: MenuPlace, again: boolean) => {
		const item = itemAt(place);
		if (item.items) return setAt({ row: place.row, sub: -1 });
		if (item.confirm && (!at.asked || again)) return setAt({ ...place, asked: true });
		onClose();
		item.run?.();
	};

	/** The mouse moved over a row. */
	const point = (place: MenuPlace) => {
		clearTimeout(crossing.current);
		const next = place.sub === null && rows[place.row].items ? { ...place, sub: -1 } : place;
		if (next.row === at.row && next.sub === at.sub && !keys) return;
		const go = () => {
			setKeys(false);
			setAt(next);
		};
		if (at.sub !== null && next.row !== at.row)
			crossing.current = window.setTimeout(go, CROSSING_MS);
		else go();
	};

	useEffect(() => () => clearTimeout(crossing.current), []);

	useEffect(() => {
		if (present) return borrowKeyboard(() => rootRef.current?.focus());
	}, [present]);

	useEffect(() => {
		if (!present) return;
		// Presses outside the dock's window reach it as "dock-dismiss-menu".
		const onMouseDown = (e: MouseEvent) => {
			if (!rootRef.current!.contains(e.target as Node)) onClose();
		};
		const onKeyDown = (e: KeyboardEvent) => {
			// Right to left, the submenu opens to the left: the arrows trade places.
			const sideways: Record<string, string> = { ArrowLeft: "ArrowRight", ArrowRight: "ArrowLeft" };
			const step = menuStep(
				flow() < 0 ? (sideways[e.key] ?? e.key) : e.key,
				at,
				rows.map((row) => row.items?.flat().length ?? 0)
			);
			// Tab has nowhere to go: the menu holds the keyboard until it closes.
			if (step || e.key === "Tab") e.preventDefault();
			if (!step) return;
			if (step === "close") return onClose();
			if ("run" in step) return pick(step.run, e.repeat);
			setKeys(true);
			setAt(step.go);
		};
		window.addEventListener("mousedown", onMouseDown);
		window.addEventListener("keydown", onKeyDown);
		return () => {
			window.removeEventListener("mousedown", onMouseDown);
			window.removeEventListener("keydown", onKeyDown);
		};
	});

	// The submenu lines up with its row, as far as the window lets it.
	const hasFlyout = !!submenu;
	const flyoutRow = hasFlyout ? at.row : -1;
	useLayoutEffect(() => {
		if (!width) return;
		const root = rootRef.current!;
		const sub = flyoutRef.current;
		const menu = layoutRect(root);
		if (!hasFlyout || !sub) return onLayout(menuInputRect(menu, null));
		const row = document.getElementById(idOf({ row: at.row, sub: null }))!;
		const { width: subWidth, height: subHeight } = layoutRect(sub);
		const wanted = row.offsetTop - scrollRef.current!.scrollTop - 6;
		// Hanging from above, it has the window's height below; else it ends with the menu.
		const floor = hangsAt === undefined ? menu.height : window.innerHeight - MARGIN - menu.y;
		const top = Math.max(MARGIN - menu.y, Math.min(wanted, floor - subHeight));
		// On the side reading goes to, while there is room there.
		const toLeft =
			flow() < 0
				? menu.x - subWidth - MARGIN >= 0
				: menu.x + width + subWidth + MARGIN > window.innerWidth;
		setFlyout({ top, toLeft });
		const subX = toLeft ? menu.x - subWidth + 4 : menu.x + width - 4;
		onLayout(
			menuInputRect(menu, { x: subX, y: menu.y + top, width: subWidth, height: subHeight })
		);
	}, [left, from, width, flyoutRow, rowIds]);

	useLayoutEffect(() => {
		if (keys && at.row >= 0)
			document.getElementById(idOf(at))?.scrollIntoView({ block: "nearest" });
	}, [at, keys]);

	const list = (listGroups: DockMenuItem[][], placeOf: (index: number) => MenuPlace) => {
		let index = 0;
		return listGroups.map((group) => (
			<div role="group" aria-label={group[0].title} className="menu-group" key={group[0].id}>
				{group[0].title && <div className="menu-title">{group[0].title}</div>}
				{group.map((item) => {
					const place = placeOf(index++);
					const active = place.sub === null ? place.row === at.row : place.sub === at.sub;
					const Icon = item.icon;
					return (
						<div
							key={item.id}
							id={idOf(place)}
							role={
								item.checked === undefined
									? "menuitem"
									: place.sub === null
										? "menuitemcheckbox"
										: "menuitemradio"
							}
							aria-checked={item.checked}
							aria-haspopup={item.items ? "menu" : undefined}
							aria-expanded={item.items ? active && hasFlyout : undefined}
							className={`menu-item${item.danger ? " is-danger" : ""}${active ? " is-active" : ""}`}
							onMouseMove={() => point(place)}
							onClick={(e) => pick(place, e.detail > 1)}
						>
							<Icon size={16} strokeWidth={1.75} />
							{item.confirm ? (
								// Both take their place, so the menu does not change size when it asks.
								<span className="menu-asks" aria-live="polite">
									<span className={active && at.asked ? "" : "is-shown"}>{item.label}</span>
									<span className={active && at.asked ? "is-shown" : ""}>{item.confirm}</span>
								</span>
							) : (
								<span>{item.label}</span>
							)}
							{item.hint && <kbd>{item.hint}</kbd>}
							{item.checked && <Check size={14} className="menu-more" />}
							{item.items && <ChevronRight size={14} className="menu-more dir-flip" />}
						</div>
					);
				})}
			</div>
		));
	};

	/** Where it comes from: the icon. */
	const origin = beside
		? `${side === "left" ? `-${MARGIN}px` : `calc(100% + ${MARGIN}px)`} ${y - (window.innerHeight - from - height)}px`
		: `${x - left}px ${hangsAt === undefined ? `calc(100% + ${MARGIN}px)` : `-${MARGIN}px`}`;
	const start = beside
		? { x: side === "left" ? -4 : 4 }
		: { y: hangsAt === undefined ? 4 : -4 };

	return (
		<div
			ref={rootRef}
			className={`context-menu${keys ? " by-keyboard" : ""}`}
			role="menu"
			aria-label={label}
			aria-activedescendant={at.row >= 0 ? idOf(at) : undefined}
			tabIndex={-1}
			style={{
				left,
				bottom: hangsAt === undefined ? from : undefined,
				top: hangsAt,
				pointerEvents: present ? undefined : "none"
			}}
			onClick={(e) => e.stopPropagation()}
			onMouseLeave={() => {
				// An open submenu stays: only a plain highlight goes out with the mouse.
				if (at.sub === null) setAt(NOWHERE);
			}}
		>
			<m.div
				className="menu-panel"
				style={{ transformOrigin: origin }}
				initial={{ opacity: 0, scale: 0.94, ...start }}
				animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
				exit={{ opacity: 0, transition: { duration: 0.11 } }}
				transition={{ duration: 0.14, ease: EASE }}
			>
				<div
					ref={scrollRef}
					className="menu-scroll"
					style={{
						maxHeight: `calc(100vh - ${(beside ? MARGIN : (hangsAt ?? from)) + MARGIN + 14}px)`
					}}
				>
					{list(groups, (row) => ({ row, sub: null }))}
				</div>
			</m.div>
			<AnimatePresence>
				{submenu && (
					<m.div
						key={at.row}
						ref={flyoutRef}
						className={`menu-panel menu-flyout${flyout.toLeft ? " to-left" : ""}`}
						role="menu"
						aria-label={rows[at.row].label}
						style={{ top: flyout.top }}
						initial={{ opacity: 0, x: flyout.toLeft ? 4 : -4 }}
						animate={{ opacity: 1, x: 0 }}
						exit={{ opacity: 0, transition: { duration: 0.08 } }}
						transition={{ duration: 0.12, ease: EASE }}
						onMouseEnter={() => clearTimeout(crossing.current)}
					>
						{list(submenu, (sub) => ({ row: at.row, sub }))}
					</m.div>
				)}
			</AnimatePresence>
		</div>
	);
}
