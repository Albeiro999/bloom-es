import { twoColors, type LookPalette } from "../lookEngine";
import { THEMES } from "./themes";

/** The colors of a look, to put over any style: they change neither its material nor its shape. */
export interface Swatch {
	id: string;
	/** The name of a palette or of a place: the same in every language. */
	name: string;
	/** Its glass, its accent and three more, to know it by. Only the first two are used. */
	colors: readonly [string, string, string, string, string];
}

/** Seven palettes of the community, with the background and the accent of each one. */
export const COMMUNITY: readonly Swatch[] = [
	{
		id: "catppuccin-mocha",
		name: "Catppuccin Mocha",
		colors: ["#1e1e2e", "#cba6f7", "#f38ba8", "#a6e3a1", "#89b4fa"]
	},
	{
		id: "catppuccin-latte",
		name: "Catppuccin Latte",
		colors: ["#eff1f5", "#8839ef", "#d20f39", "#40a02b", "#1e66f5"]
	},
	{ id: "nord", name: "Nord", colors: ["#2e3440", "#88c0d0", "#bf616a", "#a3be8c", "#81a1c1"] },
	{
		id: "rose-pine",
		name: "Rosé Pine",
		colors: ["#191724", "#ebbcba", "#eb6f92", "#9ccfd8", "#c4a7e7"]
	},
	{
		id: "tokyo-night",
		name: "Tokyo Night",
		colors: ["#1a1b26", "#7aa2f7", "#f7768e", "#9ece6a", "#bb9af7"]
	},
	{
		id: "gruvbox",
		name: "Gruvbox",
		colors: ["#282828", "#fabd2f", "#fb4934", "#b8bb26", "#83a598"]
	},
	{
		id: "dracula",
		name: "Dracula",
		colors: ["#282a36", "#bd93f9", "#ff79c6", "#50fa7b", "#8be9fd"]
	}
];

/** The six places of Bolivia, only with their colors. */
export const HERITAGE = THEMES.filter(({ look, world }) => look.color && !world);

/** A palette over what the look already has: its opacity, its blur and its movement stay. */
export const wearSwatch = ({ colors: [surface, accent] }: Swatch, over: LookPalette): LookPalette =>
	twoColors(surface, accent, over);

/** The same with a place, that has no glass of its own: it comes out of its color. */
export const wearPlace = (
	{ look: { color, saturation, brightness } }: (typeof HERITAGE)[number],
	{ opacity, blur, animated }: LookPalette
): LookPalette => ({
	mode: "custom",
	color: color!,
	saturation: saturation!,
	brightness: brightness!,
	opacity,
	blur,
	animated
});
