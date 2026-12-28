import { stepIndex } from "./dockMenuNav";

/** Where Left, Right, Home and End take the focus along the bar; null for other keys. */
export function dockStep(key: string, at: number, count: number): number | null {
	if (key === "ArrowUp" || key === "ArrowDown") return null;
	const along = key === "ArrowLeft" ? "ArrowUp" : key === "ArrowRight" ? "ArrowDown" : key;
	return stepIndex(along, at, count);
}

/** Where the highlighted row of a menu is once its rows changed: the same row if they were
 * only added to, -1 if any went away (the highlight must not land on another). */
export function keptRow(before: string[], after: string[], row: number): number {
	return row >= 0 && before.every((id) => after.includes(id)) ? after.indexOf(before[row]) : -1;
}
