import type { RegionRect } from "./windowRegion";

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

/** How far something centered over its icon moves to stay 8 px inside the window. */
export function shiftInside(element: HTMLElement): number {
	const icon = element.parentElement!.getBoundingClientRect();
	const center = icon.left + icon.width / 2;
	const half = element.offsetWidth / 2 + 8;
	return Math.max(half, Math.min(center, window.innerWidth - half)) - center;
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
