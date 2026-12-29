import type { PointerEvent as ReactPointerEvent } from "react";
import { flushSync } from "react-dom";
import type { DockSide } from "./dockGeometry";
import { GLIDE, reducedMotion, restingPlace } from "./hooks/useFlip";

/** As seen from the bar: with it at a side of the screen, `x` goes down along the
 * column, and `y` is still negative away from the edge. */
export interface DragInfo {
	/** The pointer, in the window. */
	x: number;
	/** How far it is from the press. */
	offset: { x: number; y: number };
}

/** A distance on the screen, as seen from the bar. */
export const fromBar = (side: DockSide, x: number, y: number) =>
	side === "bottom" ? { x, y } : { x: y, y: side === "left" ? -x : x };

interface IconDrag {
	onStart: () => void;
	onMove: (info: DragInfo) => void;
	/** After the click that ends the drag. */
	onEnd: (info: DragInfo) => void;
}

/** A press becomes a drag once the pointer goes this far, in px. */
const THRESHOLD = 3;

let place: (() => void) | null = null;

/** The row changed: the icon being dragged stays under the pointer. */
export const replaceDragged = () => place?.();

/** Follows a press on an icon of the Dock. Dragged, it goes along the bar with the
 * pointer, and then slides back to its place, which may be another one by then. */
export function pressIcon(
	e: ReactPointerEvent<HTMLElement>,
	drag: IconDrag,
	side: DockSide = "bottom"
) {
	if (e.button !== 0 || !e.isPrimary) return;
	const icon = e.currentTarget;
	const { pointerId, clientX, clientY } = e;
	const upright = side !== "bottom";
	const placeOf = () => restingPlace(icon)[upright ? 1 : 0];
	const start = placeOf();
	let info: DragInfo = { x: upright ? clientY : clientX, offset: { x: 0, y: 0 } };
	let dragging = false;
	const listening = new AbortController();
	const { signal } = listening;
	const follow = () => {
		const moved = `${info.offset.x + start - placeOf()}px`;
		icon.style.translate = upright ? `0px ${moved}` : moved;
	};

	const move = (event: PointerEvent) => {
		if (event.pointerId !== pointerId) return;
		info = {
			x: upright ? event.clientY : event.clientX,
			offset: fromBar(side, event.clientX - clientX, event.clientY - clientY)
		};
		if (!dragging) {
			if (Math.hypot(info.offset.x, info.offset.y) < THRESHOLD) return;
			dragging = true;
			icon.setPointerCapture(pointerId);
			icon.dataset.dragged = "";
			place = follow;
			drag.onStart();
		}
		follow();
		drag.onMove(info);
	};
	const end = (event: PointerEvent) => {
		if (event.pointerId !== pointerId) return;
		listening.abort();
		if (!dragging) return;
		setTimeout(() => {
			flushSync(() => drag.onEnd(info));
			// Once the row is drawn with it in its place.
			requestAnimationFrame(() => {
				follow();
				const from = icon.style.translate;
				if (place === follow) place = null;
				icon.style.translate = "";
				delete icon.dataset.dragged;
				if (!reducedMotion()) icon.animate({ translate: [from, "0px"] }, GLIDE);
			});
		});
	};
	window.addEventListener("pointermove", move, { signal });
	window.addEventListener("pointerup", end, { signal });
	window.addEventListener("pointercancel", end, { signal });
}
