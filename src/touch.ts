import { invoke } from "@tauri-apps/api/core";
import { subscribeSetting } from "./hooks/settingsBus";

export const TOUCH_MODE_KEY = "bloom-touch-mode";
export type TouchMode = "auto" | "on" | "off";
export const parseTouchMode = (raw: unknown): TouchMode =>
	raw === "on" || raw === "off" ? raw : "auto";

let mode = parseTouchMode(globalThis.localStorage?.getItem(TOUCH_MODE_KEY));

/** A finger or a pen, unless they are to be taken as a mouse. */
export const isTouch = (e: { pointerType: string }) =>
	mode !== "off" && (e.pointerType === "touch" || e.pointerType === "pen");

/** Whether what is on screen is as big as a finger needs: `last` is what it was used with. */
export function showsTouch(
	mode: TouchMode,
	{ tablet, last }: { tablet: boolean; last: "mouse" | "touch" | null }
): boolean {
	if (mode !== "auto") return mode === "on";
	return last ? last === "touch" : tablet;
}

/** Keeps `data-input="touch"` on <html>, until the returned function is called. */
export function watchTouch(): () => void {
	const root = document.documentElement;
	let last: "mouse" | "touch" | null = null;
	let tablet = false;
	const apply = () => {
		if (showsTouch(mode, { tablet, last })) root.dataset.input = "touch";
		else delete root.dataset.input;
	};
	const onPointer = ({ pointerType }: PointerEvent) => {
		const now = pointerType === "mouse" ? "mouse" : "touch";
		if (now === last) return;
		last = now;
		apply();
	};
	// Folding a convertible changes its screen.
	const askPosture = () =>
		invoke<boolean>("is_tablet_mode")
			.then((now) => {
				if (now === tablet) return;
				tablet = now;
				last = null;
				apply();
			})
			.catch(() => {});
	const forget = subscribeSetting(TOUCH_MODE_KEY, (raw) => {
		mode = parseTouchMode(raw);
		apply();
	});
	apply();
	void askPosture();
	const seen = { capture: true, passive: true };
	window.addEventListener("pointerdown", onPointer, seen);
	window.addEventListener("pointermove", onPointer, seen);
	window.addEventListener("resize", askPosture);
	return () => {
		forget();
		window.removeEventListener("pointerdown", onPointer, seen);
		window.removeEventListener("pointermove", onPointer, seen);
		window.removeEventListener("resize", askPosture);
	};
}

const SWIPE = 48;

/** Where a finger that moved this far goes to: 1 what is at the right, -1 at the left. */
export function swipeStep(dx: number, dy: number): 1 | -1 | 0 {
	if (Math.abs(dx) < SWIPE || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
	return dx < 0 ? 1 : -1;
}

type Pointer = Pick<PointerEvent, "pointerType" | "pointerId" | "clientX" | "clientY">;

/** A finger that goes sideways: one step for each time it is put down. */
export function createTouchSwipe() {
	let from: Pointer | null = null;
	return {
		down: (e: Pointer) => {
			from = isTouch(e) ? at(e) : null;
		},
		move: (e: Pointer) => {
			if (from?.pointerId !== e.pointerId) return 0;
			const step = swipeStep(e.clientX - from.clientX, e.clientY - from.clientY);
			if (step) from = null;
			return step;
		},
		end: () => {
			from = null;
		}
	};
}

const at = ({ pointerType, pointerId, clientX, clientY }: Pointer): Pointer => ({
	pointerType,
	pointerId,
	clientX,
	clientY
});

export const LONG_PRESS_MS = 450;
/** What a finger that stays still moves. */
const STILL = 10;

/** A finger that stays where it is: a step after 450 ms, the next one after as many more. */
export function createLongPress() {
	let from: Pointer | null = null;
	let timers: ReturnType<typeof setTimeout>[] = [];
	const cancel = () => {
		timers.forEach(clearTimeout);
		timers = [];
		from = null;
	};
	return {
		down: (e: Pointer, ...steps: (() => void)[]) => {
			cancel();
			if (!isTouch(e)) return;
			from = at(e);
			timers = steps.map((step, i) => setTimeout(step, LONG_PRESS_MS * (i + 1)));
		},
		move: (e: Pointer) => {
			if (from?.pointerId !== e.pointerId) return;
			if (Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) > STILL) cancel();
		},
		cancel
	};
}
