/**
 * Keyboard navigation of the dock's menus, as pure functions: each takes where
 * the highlight is and the key pressed, and says where it goes.
 */

/** Where the highlight goes in a list of `count` rows, or null if the key does
 * not move it. `at` is -1 with nothing highlighted; both ends wrap around. */
export function stepIndex(key: string, at: number, count: number): number | null {
	if (count === 0) return null;
	if (key === "ArrowDown") return (at + 1) % count;
	if (key === "ArrowUp") return at <= 0 ? count - 1 : at - 1;
	if (key === "Home") return 0;
	if (key === "End") return count - 1;
	return null;
}

/** The same in a grid read left to right: sideways one by one, up and down by
 * whole rows as far as the grid goes. */
export function stepGrid(key: string, at: number, count: number, columns: number): number | null {
	if (key === "ArrowRight") return stepIndex("ArrowDown", at, count);
	if (key === "ArrowLeft") return stepIndex("ArrowUp", at, count);
	if (at >= 0 && key === "ArrowDown") return Math.min(at + columns, count - 1);
	if (at >= 0 && key === "ArrowUp") return Math.max(at - columns, 0);
	return stepIndex(key, at, count);
}

/** The highlighted row, and the one inside its submenu: null while the submenu
 * is closed, -1 while it is open with nothing highlighted in it. */
export interface MenuPlace {
	row: number;
	sub: number | null;
}

export const NOWHERE: MenuPlace = { row: -1, sub: null };

export type MenuStep = { go: MenuPlace } | { run: MenuPlace } | "close" | null;

/**
 * What a key does in a menu whose row `i` has `subRows[i]` rows in its submenu
 * (0 without one): move the highlight, run the highlighted row, close the menu,
 * or nothing.
 */
export function menuStep(key: string, at: MenuPlace, subRows: number[]): MenuStep {
	const { row, sub } = at;
	const enter = key === "Enter" || key === " ";
	if (sub !== null && sub >= 0) {
		if (key === "ArrowLeft" || key === "Escape") return { go: { row, sub: null } };
		if (enter) return { run: at };
		const next = stepIndex(key, sub, subRows[row]);
		return next === null ? null : { go: { row, sub: next } };
	}
	if (key === "Escape") return "close";
	if (row >= 0 && subRows[row] > 0 && (enter || key === "ArrowRight"))
		return { go: { row, sub: 0 } };
	if (row >= 0 && enter) return { run: { row, sub: null } };
	const next = stepIndex(key, row, subRows.length);
	return next === null ? null : { go: { row: next, sub: null } };
}
