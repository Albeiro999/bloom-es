import type { PointerEvent as ReactPointerEvent } from "react";
import { flushSync } from "react-dom";
import { GLIDE, reducedMotion, restingPlace } from "./hooks/useFlip";

export interface DragInfo {
	/** The pointer, in the window. */
	x: number;
	/** How far it is from the press. */
	offset: { x: number; y: number };
}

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
export function pressIcon(e: ReactPointerEvent<HTMLElement>, drag: IconDrag) {
	if (e.button !== 0 || !e.isPrimary) return;
	const icon = e.currentTarget;
	const { pointerId, clientX, clientY } = e;
	const [start] = restingPlace(icon);
	let info: DragInfo = { x: clientX, offset: { x: 0, y: 0 } };
	let dragging = false;
	const listening = new AbortController();
	const { signal } = listening;
	const follow = () => {
		icon.style.translate = `${info.offset.x + start - restingPlace(icon)[0]}px`;
	};

	const move = (event: PointerEvent) => {
		if (event.pointerId !== pointerId) return;
		info = {
			x: event.clientX,
			offset: { x: event.clientX - clientX, y: event.clientY - clientY }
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
