import type { RegionRect } from "./windowRegion";

/** The edge of the screen the Dock is at (`bloom-dock-side`). */
export type DockSide = "bottom" | "left" | "right";
/** How it is there (`bloom-dock-shape`). */
export type DockShape = "docked" | "floating" | "full-width";

export const parseDockSide = (raw: unknown): DockSide =>
	raw === "left" || raw === "right" ? raw : "bottom";
export const parseDockShape = (raw: unknown): DockShape =>
	raw === "floating" || raw === "full-width" ? raw : "docked";

const DOCK_RADIUS = 18;
/** `bloom-dock-radius`: how round the free corners of the bar are, in px. */
export function parseDockRadius(raw: unknown): number {
	const radius = parseFloat(String(raw));
	return Number.isFinite(radius) ? Math.min(32, Math.max(0, radius)) : DOCK_RADIUS;
}

/** Between a floating Dock and the edge of the screen. geometry.rs reserves the same. */
export const FLOATING_MARGIN = 8;

interface Size {
	width: number;
	height: number;
}

/** The box that holds all of these. */
export function unionRect(first: RegionRect, ...others: RegionRect[]): RegionRect {
	const all = [first, ...others];
	const x = Math.min(...all.map((rect) => rect.x));
	const y = Math.min(...all.map((rect) => rect.y));
	return {
		x,
		y,
		width: Math.max(...all.map((rect) => rect.x + rect.width)) - x,
		height: Math.max(...all.map((rect) => rect.y + rect.height)) - y
	};
}

/** Where a bar `length` px long and `depth` px deep rests: in the middle of its side. */
export function barBox(
	{ width, height }: Size,
	side: DockSide,
	length: number,
	depth: number,
	margin = 0
): RegionRect {
	if (side === "bottom")
		return { x: (width - length) / 2, y: height - margin - depth, width: length, height: depth };
	return {
		x: side === "left" ? margin : width - margin - depth,
		y: (height - length) / 2,
		width: depth,
		height: length
	};
}

/** The box of the bar with `by` px more on the side of the desktop. */
export function growBar(rect: RegionRect, side: DockSide, by: number): RegionRect {
	if (side === "bottom") return { ...rect, y: rect.y - by, height: rect.height + by };
	return { ...rect, x: side === "left" ? rect.x : rect.x - by, width: rect.width + by };
}

/** A box of the bar, up to the edge of the screen: the pointer thrown against it gets there. */
export function reachEdge(rect: RegionRect, side: DockSide, { width, height }: Size): RegionRect {
	if (side === "bottom") return { ...rect, height: height - rect.y };
	if (side === "right") return { ...rect, width: width - rect.x };
	return { ...rect, x: 0, width: rect.x + rect.width };
}

/** Where something opens from an icon, in window pixels. */
export interface PopupAnchor {
	/** Center of the icon. With the bar at a side, the edge of the popup next to the bar. */
	x: number;
	/** Distance from the window's bottom. Only for a bar at the bottom. */
	bottom: number;
	/** Center of the icon from the top. Only for a bar at a side. */
	y: number;
}

/** Over its icon, or beside it with the bar at a side, and inside the window. */
export function popupPlace(
	at: PopupAnchor,
	side: DockSide,
	box: Size,
	room: Size,
	margin = 8
): { left: number; bottom: number } {
	const inside = (start: number, size: number, all: number) =>
		Math.max(margin, Math.min(start, all - size - margin));
	if (side === "bottom")
		return { left: inside(at.x - box.width / 2, box.width, room.width), bottom: at.bottom };
	return {
		left: inside(side === "left" ? at.x : at.x - box.width, box.width, room.width),
		bottom: inside(room.height - at.y - box.height / 2, box.height, room.height)
	};
}

// The expanded content stays mounted while the animated bar shrinks to its
// hidden pill. Use its natural width, not the live hit area or preview padding.
export function dockOverlapSpan(
	viewportWidth: number,
	contentWidth: number,
	horizontalPadding: number
) {
	const width = Math.round(contentWidth + horizontalPadding);
	return { x: Math.round((viewportWidth - width) / 2), width };
}

/**
 * The scale at which the dock's row fits in a bar `room` px wide: 1 while there
 * is room, less with many programs. At full size an icon takes 48 px with its gap
 * and a divider 17; the bar has 8 px of padding on each side.
 */
export function rowFit(room: number, icons: number, dividers: number): number {
	return Math.min(1, (room - 16) / Math.max(1, icons * 48 + dividers * 17 - 12));
}

/** Whether a row with these labels beside its icons fits without shrinking. */
export function labelsFit(room: number, icons: number, dividers: number, labels: number[]) {
	const names = labels.reduce((sum, width) => sum + width, 0);
	return icons * 48 + dividers * 17 - 12 + names <= room - 16;
}

/** How far something centered over its icon, or beside it, moves to stay 8 px inside the window. */
export function shiftInside(element: HTMLElement, upright = false): number {
	const icon = element.parentElement!.getBoundingClientRect();
	const center = upright ? icon.top + icon.height / 2 : icon.left + icon.width / 2;
	const half = (upright ? element.offsetHeight : element.offsetWidth) / 2 + 8;
	const room = upright ? window.innerHeight : window.innerWidth;
	return Math.max(half, Math.min(center, room - half)) - center;
}

/** Where an element will rest: its box without the transform that is bringing it in. */
export function layoutRect(element: HTMLElement): RegionRect {
	return {
		x: element.offsetLeft,
		y: element.offsetTop,
		width: element.offsetWidth,
		height: element.offsetHeight
	};
}

/**
 * The context menu's input rectangle in window CSS pixels: the menu and its
 * open submenu, which can reach above or below the menu's own box.
 */
export function menuInputRect(menu: RegionRect, submenu: RegionRect | null): RegionRect {
	const shown = submenu ?? menu;
	const left = Math.min(menu.x, shown.x);
	const top = Math.min(menu.y, shown.y);
	const right = Math.max(menu.x + menu.width, shown.x + shown.width);
	const bottom = Math.max(menu.y + menu.height, shown.y + shown.height);
	return {
		x: Math.round(left),
		y: Math.round(top),
		width: Math.round(right - left),
		height: Math.round(bottom - top)
	};
}

/**
 * The flight of a window to its icon in the Dock, in physical pixels from the corner of
 * the display; null if the window was on another one. `icon` is in the Dock's window,
 * which is `room` CSS pixels large and against its edge of the screen.
 */
export function flightToIcon(
	from: RegionRect,
	icon: RegionRect,
	side: DockSide,
	room: Size,
	monitor: RegionRect,
	ratio: number
): { from: RegionRect; to: RegionRect } | null {
	const [x, y] = [from.x - monitor.x, from.y - monitor.y];
	const [middleX, middleY] = [x + from.width / 2, y + from.height / 2];
	if (middleX < 0 || middleY < 0 || middleX > monitor.width || middleY > monitor.height)
		return null;
	const left = side === "right" ? monitor.width - room.width * ratio : 0;
	const top = side === "bottom" ? monitor.height - room.height * ratio : 0;
	return {
		from: { x, y, width: from.width, height: from.height },
		to: {
			x: left + icon.x * ratio,
			y: top + icon.y * ratio,
			width: icon.width * ratio,
			height: icon.height * ratio
		}
	};
}
