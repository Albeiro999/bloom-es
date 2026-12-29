import { DEFAULT_RECIPE, twoColors, type BloomLookRecipe, type LookPalette } from "../lookEngine";
import { STYLED } from "./loadStyle";

type StyleId = (typeof STYLED)[number];

/** The glass, the accent, and what is not as in Bloom. */
const palette = (surface: string, color: string, rest: Partial<LookPalette> = {}): LookPalette => ({
	...twoColors(surface, color),
	opacity: 1,
	blur: 0,
	...rest
});

const RECIPES: Record<StyleId, Omit<BloomLookRecipe, "version" | "style">> = {
	"liquid-glass": {
		material: "liquid",
		geometry: "soft",
		palette: palette("#1e232d", "#5eb0ff", { opacity: 0.78, blur: 30 }),
		font: "bloom",
		flowerFinish: "liquid-glass",
		motion: "crisp-apple"
	},
	"vision-spatial": {
		material: "frosted",
		geometry: "capsule",
		palette: palette("#50545c", "#ffffff", { opacity: 0.86, blur: 36 }),
		font: "bloom",
		flowerFinish: "color",
		flowerShape: "circle",
		motion: "silk-slow"
	},
	// Its color is the one of Windows, and this one only until it is known.
	"fluent-2": {
		material: "mica",
		geometry: "sharp",
		palette: {
			mode: "adaptive",
			color: "#0078d4",
			saturation: 0.12,
			brightness: 0.14,
			opacity: 0.92,
			blur: 30,
			animated: "off"
		},
		font: "system",
		flowerFinish: "color",
		flowerDepth: 0.8,
		motion: "snappy-pro"
	},
	"oled-stealth": {
		material: "solid",
		geometry: "flare",
		palette: palette("#000000", "#ffffff"),
		font: "bloom",
		flowerFinish: "night",
		motion: "snappy-pro"
	},
	"swiss-bento": {
		material: "solid",
		geometry: "soft",
		palette: palette("#17181c", "#7c85f5"),
		font: "bloom",
		flowerFinish: "silver",
		flowerShape: "squircle",
		motion: "snappy-pro"
	},
	"tactile-ceramic": {
		material: "ceramic",
		geometry: "soft",
		palette: palette("#e7e4de", "#d9480f"),
		font: "custom:Bahnschrift",
		flowerFinish: "ceramic",
		flowerDepth: 0.7,
		motion: "crisp-apple"
	},
	"warm-paper": {
		material: "paper",
		geometry: "sharp",
		palette: palette("#f3ead8", "#9c3f22"),
		font: "custom:Sitka Text",
		flowerFinish: "duotone",
		motion: "zero-motion"
	},
	"nothing-dot-matrix": {
		material: "solid",
		geometry: "capsule",
		palette: palette("#141415", "#d71921"),
		font: "custom:Cascadia Mono",
		flowerFinish: "mono-dot",
		flowerShape: "circle",
		motion: "snappy-pro"
	},
	"cyber-hud": {
		material: "solid",
		geometry: "bevel",
		palette: palette("#0e1824", "#35d3f2", { opacity: 0.94, blur: 16 }),
		font: "condensed",
		flowerFinish: "neon",
		flowerShape: "hex",
		motion: "snappy-pro"
	},
	"botanical-luxury": {
		material: "solid",
		geometry: "soft",
		palette: palette("#0b2a20", "#d8b98a", { opacity: 0.96, blur: 24 }),
		font: "bloom",
		flowerFinish: "porcelain",
		flowerDepth: 1.2,
		motion: "silk-slow"
	},
	// Dressed with the wallpaper, and with this lilac where it has no color.
	petalo: {
		material: "solid",
		geometry: "capsule",
		palette: {
			mode: "wallpaper",
			color: "#7a55c7",
			saturation: 0.55,
			brightness: 0.91,
			opacity: 1,
			blur: 0,
			animated: "off"
		},
		font: "bloom",
		flowerFinish: "adaptive",
		flowerShape: "flower",
		motion: "playful-spring"
	},
	pixel: {
		material: "solid",
		geometry: "pixel",
		palette: palette("#1d2b53", "#ffcc27"),
		font: "custom:Lucida Console",
		flowerFinish: "duotone",
		flowerShape: "squircle",
		motion: "snappy-pro"
	},
	calcomanias: {
		material: "sticker",
		geometry: "soft",
		palette: palette("#f6e9cf", "#d6432a"),
		font: "bloom",
		flowerFinish: "color",
		flowerDepth: 1.3,
		motion: "playful-spring"
	},
	rocio: {
		material: "glass",
		geometry: "soft",
		palette: palette("#14292d", "#8fdcd3", { opacity: 0.74, blur: 26 }),
		font: "bloom",
		flowerFinish: "liquid-glass",
		flowerDepth: 0.8,
		motion: "silk-slow"
	},
	burbuja: {
		material: "liquid",
		geometry: "capsule",
		palette: palette("#0f5f9e", "#b5ec5a", { opacity: 0.88, blur: 20 }),
		font: "system",
		flowerFinish: "color",
		flowerDepth: 0.6,
		motion: "playful-spring"
	},
	telar: {
		material: "woven",
		geometry: "sharp",
		palette: palette("#35121b", "#f2a73b"),
		font: "bloom",
		flowerFinish: "color",
		flowerDepth: 1.2,
		motion: "crisp-apple"
	}
};

/** Each style as it comes: its material, its shape, its colors, its letters, its flowers and
 * how it moves. Any of the six can be changed later, and the style stays. */
export const STYLE_RECIPES = {
	bloom: DEFAULT_RECIPE,
	...Object.fromEntries(
		STYLED.map((style) => [style, { version: 1, style, ...RECIPES[style] } as BloomLookRecipe])
	)
} as Record<BloomLookRecipe["style"], BloomLookRecipe>;
