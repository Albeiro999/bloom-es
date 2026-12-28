// The colors of a flower of glass, from those of its program. Without a browser, since
// the garden is put in order while the page is built: see flower.build.tsx.
import type { BloomLook } from "../src/bloomIcons/match";
import { PETALS } from "../src/bloomIcons/petals";
import { hex, type Color } from "./world/glass";

/** The colors of its petals, light to deep. */
export const colorsOf = (look: BloomLook) => (look.app ? look.app.colors : look.colors!);

/** A color of a gradient, 0 to 1. */
function along(colors: string[], at: number): Color {
	const place = Math.min(0.999, Math.max(0, at)) * (colors.length - 1);
	const [a, b] = [hex(colors[Math.floor(place)]), hex(colors[Math.floor(place) + 1] ?? colors[0])];
	return a.map((v, i) => v + (b[i] - v) * (place % 1)) as unknown as Color;
}

/** The colors of a flower of glass: each petal, the middle and the shade. */
export function glassColors(look: BloomLook) {
	const colors = colorsOf(look);
	const { count } = PETALS[look.app ? look.app.petals : look.petals];
	return {
		petals: Array.from({ length: count }, (_, i) => {
			if (look.app?.sectors)
				return hex(colors[Math.floor(((i + 0.5) * colors.length) / count) % colors.length]);
			// As in the icon: the light comes from the top left.
			const turn = (i / count) * 2 * Math.PI;
			return along(colors, 0.5 + (0.27 * Math.sin(turn) - 0.38 * Math.cos(turn)) * 0.95);
		}),
		heart: along(colors, 0.62),
		deep: along(colors, 1)
	};
}

/** Greys first, and then around the rainbow. */
export function hueOf(look: BloomLook): number {
	const [r, g, b] = along(colorsOf(look), 0.5);
	const [top, low] = [Math.max(r, g, b), Math.min(r, g, b)];
	if (top - low < 0.13) return top - 2;
	const around =
		top === r
			? ((g - b) / (top - low) + 6) % 6
			: top === g
				? (b - r) / (top - low) + 2
				: (r - g) / (top - low) + 4;
	// It starts at the pinks, so that the reds stay together.
	return (around + 0.6) % 6;
}
