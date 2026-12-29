import type { BloomLookRecipe, LookStyle } from "../lookEngine";

/** The sheet of each style. A window downloads only the one that is on. */
const SHEETS: Record<Exclude<LookStyle, "bloom">, () => Promise<unknown>> = {
	"liquid-glass": () => import("./liquid-glass.css"),
	"vision-spatial": () => import("./vision-spatial.css"),
	"fluent-2": () => import("./fluent-2.css"),
	"oled-stealth": () => import("./oled-stealth.css"),
	"swiss-bento": () => import("./swiss-bento.css"),
	"tactile-ceramic": () => import("./tactile-ceramic.css"),
	"warm-paper": () => import("./warm-paper.css"),
	"nothing-dot-matrix": () => import("./nothing-dot-matrix.css"),
	"cyber-hud": () => import("./cyber-hud.css"),
	"botanical-luxury": () => import("./botanical-luxury.css"),
	petalo: () => import("./petalo.css"),
	pixel: () => import("./pixel.css"),
	calcomanias: () => import("./calcomanias.css"),
	rocio: () => import("./rocio.css"),
	burbuja: () => import("./burbuja.css"),
	telar: () => import("./telar.css")
};
export const STYLED = Object.keys(SHEETS) as (keyof typeof SHEETS)[];

/** What a look needs from CSS; the palette and the motion need nothing. */
export type Worn = Pick<BloomLookRecipe, "style" | "material" | "geometry" | "font">;

const loading = new Map<string, Promise<unknown>>();
const bring = (name: string, load: () => Promise<unknown>) => {
	let sheet = loading.get(name);
	if (!sheet) {
		// One that did not arrive is asked for again the next time.
		sheet = load().catch((error) => {
			loading.delete(name);
			console.error(`Could not load the style ${name}:`, error);
		});
		loading.set(name, sheet);
	}
	return sheet;
};

/**
 * Brings the sheets of a look: look.css, that knows the materials and the shapes, and the
 * one of its style. Bloom as it comes needs none, and downloads none. Says whether there
 * was something to bring.
 */
export async function loadStyle({ style, material, geometry, font }: Worn): Promise<boolean> {
	if (style === "bloom" && material === "glass" && geometry === "flare" && font === "bloom")
		return false;
	await Promise.all([
		bring("look", () => import("./look.css")),
		style !== "bloom" && bring(style, SHEETS[style])
	]);
	return true;
}
