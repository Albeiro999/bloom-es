import type { Hud } from "./hudSide";

/** The shapes of the volume and brightness bars. */
export const HUD_LAYOUTS = [
	"side-reflective",
	"horizontal-pill",
	"radial-dial",
	"hairline",
	"island-unified"
] as const;
export type HudLayoutId = (typeof HUD_LAYOUTS)[number];
/** What is drawn by the overlay: `island-unified` is drawn by the Island, or at the side. */
export type HudLook = Exclude<HudLayoutId, "island-unified">;

/** How the level is told. */
export const HUD_METERS = ["fluid", "steps-16", "dot-matrix", "thermal"] as const;
export type HudMeter = (typeof HUD_METERS)[number];

export type HudEdge = "top" | "bottom";

export const HUD_LAYOUT_KEY = "bloom-hud-layout";
export const HUD_METER_KEY = "bloom-hud-meter";
/** Where the capsule goes. */
export const HUD_EDGE_KEY = "bloom-hud-edge";

export const parseHudLayout = (raw: unknown): HudLayoutId =>
	HUD_LAYOUTS.find((id) => id === raw) ?? "side-reflective";
export const parseHudMeter = (raw: unknown): HudMeter =>
	HUD_METERS.find((id) => id === raw) ?? "fluid";
export const parseHudEdge = (raw: unknown): HudEdge => (raw === "top" ? "top" : "bottom");

/** What the overlay draws. A line has no room for the mixer: with it open, it is the card. */
export function hudLook(layout: HudLayoutId, mixerOpen = false): HudLook {
	if (layout === "island-unified" || (layout === "hairline" && mixerOpen)) return "side-reflective";
	return layout;
}

/** Whether it is away from the slots at the sides, the only place where the mouse hook looks
 * for a card (`hud::over_any_card` in services.rs): these have to say where they are. */
export const isFloating = (look: HudLook) => look === "horizontal-pill" || look === "radial-dial";

/** The size of each look in CSS px, before `bloom-scale`. */
export const HUD_SIZE: Record<HudLook, { width: number; height: number }> = {
	// The mouse hook's `hud::CARD_WIDTH` and `hud::CARD_HEIGHT`.
	"side-reflective": { width: 42, height: 196 },
	hairline: { width: 42, height: 196 },
	"horizontal-pill": { width: 240, height: 48 },
	"radial-dial": { width: 124, height: 124 }
};
const PILL_MIXER_HEIGHT = 150;

/** The visible card, with the mixer `mixerWidth` wide if it is open. */
export function shellSize(look: HudLook, mixerWidth = 0): { width: number; height: number } {
	const { width, height } = HUD_SIZE[look];
	if (!mixerWidth) return { width, height };
	return look === "horizontal-pill"
		? { width, height: height + PILL_MIXER_HEIGHT }
		: { width: width + mixerWidth, height };
}

/** Between the two capsules when both are out. */
const PILL_GAP = 8;
/** The volume goes farther from the edge, so its mixer opens away from the brightness.
 * `offset`: its slot at the side (`hudSlotOffsets`), above the middle for the volume. */
export const pillLift = (offset: number) =>
	offset < 0 ? HUD_SIZE["horizontal-pill"].height + PILL_GAP : 0;

/** What a level is drawn as: an upright bar, a lying one, a ring or a line. */
export type LevelShape = "bar" | "row" | "dial" | "line";
export const LEVEL_SHAPE: Record<HudLook, LevelShape> = {
	"side-reflective": "bar",
	"horizontal-pill": "row",
	"radial-dial": "dial",
	hairline: "line"
};

/** How many rows of dots each shape has along the level. */
export const DOTS: Record<LevelShape, number> = { bar: 20, row: 24, dial: 36, line: 28 };

/** The level as its meter can show it: whole steps, and at least one if there is any. */
export function meterLevel(meter: HudMeter, shape: LevelShape, level: number): number {
	const steps = meter === "steps-16" ? 16 : meter === "dot-matrix" ? DOTS[shape] : 0;
	if (!steps || level <= 0) return Math.max(0, level);
	return (Math.max(1, Math.round((Math.min(100, level) / 100) * steps)) / steps) * 100;
}

const HEAT = [
	[0, "info"],
	[35, "ok"],
	[70, "warn"],
	[100, "danger"]
] as const;

/** The color of a level by its heat, from the tokens of the theme. */
export function heatAt(level: number): string {
	const at = Math.min(100, Math.max(0, level));
	const next = Math.max(
		1,
		HEAT.findIndex(([stop]) => at <= stop)
	);
	const [[from, cool], [to, hot]] = [HEAT[next - 1], HEAT[next]];
	const share = Math.round(((at - from) / (to - from)) * 100);
	return `color-mix(in oklab, var(--state-${hot}) ${share}%, var(--state-${cool}))`;
}

/** The ring is open at the bottom: it starts at 135 degrees and goes 270 clockwise. */
const DIAL_START = 135;
const DIAL_SWEEP = 270;

interface Box {
	left: number;
	top: number;
	width: number;
	height: number;
}

/**
 * The level a point asks for. In a bar it can be past its ends. `from`: the level it has while
 * the pointer drags it, so that crossing the opening of the ring does not go from 100 to 0.
 */
export function levelAt(shape: LevelShape, box: Box, x: number, y: number, from?: number): number {
	if (shape === "row") return ((x - box.left) / box.width) * 100;
	if (shape !== "dial") return ((box.top + box.height - y) / box.height) * 100;
	const angle = Math.atan2(y - box.top - box.height / 2, x - box.left - box.width / 2);
	const turn = ((angle * 180) / Math.PI - DIAL_START + 720) % 360;
	const end = turn < DIAL_SWEEP + (360 - DIAL_SWEEP) / 2 ? 100 : 0;
	const level = turn <= DIAL_SWEEP ? (turn / DIAL_SWEEP) * 100 : end;
	return from !== undefined && Math.abs(level - from) > 60 ? (from > 50 ? 100 : 0) : level;
}

/** Overlay → Island of its same display, for `island-unified`. */
export const ISLAND_HUD_EVENT = "island-hud";
/** Island → overlay (`from`): it is showing it. Without this, the overlay draws its card. */
export const ISLAND_HUD_SHOWN_EVENT = "island-hud-shown";
/** Island → overlay (`from`): the button of the mixer was pressed. */
export const ISLAND_HUD_MIXER_EVENT = "island-hud-mixer";
export interface IslandHud {
	hud: Hud;
	/** 0 to 100, kept while it is muted. */
	percent: number;
	muted: boolean;
	meter: HudMeter;
	/** The label of the overlay that asks, to answer to it with `emitTo`. */
	from: string;
}

/** The Island that draws in the place of an overlay. */
export const islandOf = (overlayLabel: string) => overlayLabel.replace(/^overlay/, "main");

/** What the Island may take to answer before the card comes out. */
const ANSWER_MS = 160;

/**
 * Lets the Island draw a HUD, as long as it answers. The first time that it does not (it is
 * hidden, or behind a game) the card comes out a moment later, and from then on at once, until
 * the Island answers again.
 */
export function createIslandHandover(
	send: (what: IslandHud) => void,
	showCard: (hud: Hud) => void,
	answerMs = ANSWER_MS
) {
	let answers = true;
	const waiting = new Map<Hud, ReturnType<typeof setTimeout>>();
	const settle = (hud: Hud) => {
		clearTimeout(waiting.get(hud));
		waiting.delete(hud);
	};
	return {
		/** Whether the Island has it. Otherwise the card has to be shown now. */
		offer(what: IslandHud): boolean {
			send(what);
			if (!answers) return false;
			// Not again with each step: while a key is held they come faster than the wait.
			if (!waiting.has(what.hud))
				waiting.set(
					what.hud,
					setTimeout(() => {
						waiting.delete(what.hud);
						answers = false;
						showCard(what.hud);
					}, answerMs)
				);
			return true;
		},
		shown(hud: Hud) {
			answers = true;
			settle(hud);
		},
		stop() {
			for (const hud of [...waiting.keys()]) settle(hud);
		}
	};
}
