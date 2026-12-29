export type DockIconStyle = "system" | "mono" | "bloom";

export function parseIconStyle(raw: string | null): DockIconStyle {
	return raw === "mono" || raw === "bloom" ? raw : "system";
}

/** How the Dock marks the program in front. */
export const ACTIVE_STYLES = ["line", "dot", "pill", "glow", "none"] as const;
export type DockActiveStyle = (typeof ACTIVE_STYLES)[number];

export function parseActiveStyle(raw: string | null): DockActiveStyle {
	return ACTIVE_STYLES.find((style) => style === raw) ?? "line";
}

/** Material of the Bloom style: petals in each program's colors, or neutral
 * petals with the symbol in color (silver has no color at all). */
export type BloomIconTone = "color" | "porcelain" | "night" | "silver";

export function parseIconTone(raw: string | null): BloomIconTone {
	return raw === "porcelain" || raw === "night" || raw === "silver" ? raw : "color";
}

/** The four of above, and six more that only a look can put on (lookEngine.ts). */
export const FLOWER_FINISHES = [
	"color",
	"porcelain",
	"night",
	"silver",
	"liquid-glass",
	"neon",
	"duotone",
	"ceramic",
	"adaptive",
	"mono-dot"
] as const;
export type BloomIconFinish = (typeof FLOWER_FINISHES)[number];

/**
 * The tone closest to a finish. It is what `bloom-dock-icon-tone` keeps: the windows, the
 * website and a Bloom from before only know the four, and BloomBadge puts the finish back.
 */
export const toneOf = (finish: BloomIconFinish): BloomIconTone =>
	(
		{
			"liquid-glass": "color",
			neon: "night",
			duotone: "color",
			ceramic: "porcelain",
			adaptive: "color",
			"mono-dot": "night"
		} as Partial<Record<BloomIconFinish, BloomIconTone>>
	)[finish] ?? (finish as BloomIconTone);

/** `natural` leaves each program its own flower; the others make them all alike. */
export const FLOWER_SHAPES = ["natural", "flower", "squircle", "hex", "circle"] as const;
export type FlowerShape = (typeof FLOWER_SHAPES)[number];

/** How a flower is drawn. `depth` is how deep its petals are cut: 1 is how they come. */
export interface FlowerForm {
	finish: BloomIconFinish;
	shape: FlowerShape;
	depth: number;
}

export const MIN_DEPTH = 0.4;
export const MAX_DEPTH = 1.6;

/** The size of every silhouette in petals.ts: the radius of the circle with its same area. */
const RADIUS = 44.5;

/** A closed path around (50, 50) with every point at another distance from there. */
const reshape = (path: string, at: (radius: number, angle: number) => number) =>
	path.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, a, b) => {
		const [x, y] = [Number(a) - 50, Number(b) - 50];
		const angle = Math.atan2(y, x);
		const radius = at(Math.hypot(x, y), angle);
		return `${(50 + radius * Math.cos(angle)).toFixed(1)} ${(50 + radius * Math.sin(angle)).toFixed(1)}`;
	});

/** A polygon with soft corners and an even number of sides: how far its edge is, by angle. */
const polygon = (sides: number, sharp: number, size: number) => ({
	count: sides,
	edge: (angle: number) => {
		const towards = Array.from({ length: sides / 2 }, (_, i) => angle - (i * 2 * Math.PI) / sides);
		return (
			size * towards.reduce((sum, a) => sum + Math.abs(Math.cos(a)) ** sharp, 0) ** (-1 / sharp)
		);
	}
});
const SOLIDS = {
	circle: { count: 8, edge: () => 1 },
	squircle: polygon(4, 4.6, 0.915),
	hex: polygon(6, 15, 0.965)
};

interface Petals {
	count: number;
	path: string;
}
const formed = new Map<string, Petals>();

/** The silhouette of a flower with the shape and the depth of the look. */
export function formOf(
	own: Petals,
	{ shape, depth }: Pick<FlowerForm, "shape" | "depth">,
	/** The silhouettes the common shapes are made from: the flower of all, and the one with most points. */
	base: { flower: Petals; dense: Petals }
): Petals {
	if (shape === "natural" && depth === 1) return own;
	const key = `${shape} ${depth} ${shape === "natural" ? own.path : ""}`;
	let petals = formed.get(key);
	if (!petals) {
		if (shape === "natural" || shape === "flower") {
			const { count, path } = shape === "natural" ? own : base.flower;
			petals = { count, path: reshape(path, (radius) => RADIUS + (radius - RADIUS) * depth) };
		} else {
			const { count, edge } = SOLIDS[shape];
			petals = { count, path: reshape(base.dense.path, (_, angle) => RADIUS * edge(angle)) };
		}
		formed.set(key, petals);
	}
	return petals;
}

// --- The real icons, all with one silhouette (`bloom-dock-icon-mask`) ---

export const ICON_MASK_KEY = "bloom-dock-icon-mask";
/** `off` leaves them as they come; `natural`, each one with a silhouette of its own. */
export const ICON_MASKS = ["off", "circle", "squircle", "flower", "natural"] as const;
export type IconMask = (typeof ICON_MASKS)[number];

export const parseIconMask = (raw: unknown): IconMask =>
	ICON_MASKS.find((mask) => mask === raw) ?? "off";

/**
 * Whether an icon already fills a square, by its pixels: then the silhouette cuts it, and
 * otherwise it goes smaller, over a plate. Three of its four corners have to be opaque,
 * a little inside: most squares come with their corners rounded.
 */
export function fillsSquare(pixels: Uint8ClampedArray, size: number): boolean {
	const near = Math.round(size * 0.14);
	const far = size - 1 - near;
	const opaque = ([x, y]: number[]) => pixels[(y * size + x) * 4 + 3] > 200;
	const corners = [
		[near, near],
		[far, near],
		[near, far],
		[far, far]
	];
	return corners.filter(opaque).length >= 3;
}
