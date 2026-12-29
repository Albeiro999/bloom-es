/**
 * The real icons of the Dock, all with one silhouette (`bloom-dock-icon-mask`). An icon that is
 * already a square fills it, and any other goes smaller over a plate with its own color.
 *
 * It marks the images from outside, so whoever draws an icon does not have to know. While it is
 * off, theme.ts does not even bring this.
 */
import { vividPair } from "../bloomIcons/iconColors";
import { PETALS } from "../bloomIcons/petals";
import { fillsSquare, formOf, type IconMask } from "../dockIconStyle";
import "./iconMask.css";

/** Not Bloom's own: those are drawn as they have to be. */
const ICONS = ".dock-icon > img:not(.bloom-icon-img, .bloom-settings-icon)";
const SIZE = 32;

interface Plate {
	color: string;
	/** The icon is a square, and covers it all. */
	full: boolean;
}

/** What goes behind an icon, by its pixels: its own hue, pale under a dark icon and deep under
 * a light one, so that it always stands out. A square only shows it in the tips of the petals,
 * where it goes on with its color. */
export function plateOf(pixels: Uint8ClampedArray, size: number): Plate {
	let [light, seen] = [0, 0];
	for (let i = 0; i < pixels.length; i += 4) {
		const alpha = pixels[i + 3] / 255;
		light += (0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]) * alpha;
		seen += 255 * alpha;
	}
	const pale = light / (seen || 1) < 0.68;
	const full = fillsSquare(pixels, size);
	const [own, deep] = vividPair(pixels) ?? [];
	if (!own) return { full, color: pale === full ? "#2b2d33" : "#e3e6eb" };
	if (full) return { full, color: pale ? deep! : own };
	return { full, color: `oklch(from ${own} ${pale ? "0.91 0.06" : "0.34 0.075"} h)` };
}

/** A silhouette as an image for `mask`. With `natural` each program has one of the eight, always
 * the same one. */
export function silhouette(mask: Exclude<IconMask, "off">, name = ""): string {
	const flowers = Object.values(PETALS);
	const turn = [...name].reduce((sum, char) => (sum * 31 + char.codePointAt(0)!) % 9973, 7);
	const own = mask === "natural" ? flowers[turn % flowers.length] : PETALS.eight;
	const { path } = formOf(
		own,
		{ shape: mask, depth: 1 },
		{ flower: PETALS.eight, dense: PETALS.sun }
	);
	const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='5 5 90 90'><path d='${path}'/></svg>`;
	return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

const plates = new Map<string, Promise<Plate>>();
function plateFor(src: string): Promise<Plate> {
	let plate = plates.get(src);
	if (!plate) {
		plate = (async () => {
			const image = new Image();
			image.crossOrigin = "anonymous";
			image.src = src;
			await image.decode();
			const canvas = new OffscreenCanvas(SIZE, SIZE);
			const context = canvas.getContext("2d", { willReadFrequently: true })!;
			context.drawImage(image, 0, 0, SIZE, SIZE);
			return plateOf(context.getImageData(0, 0, SIZE, SIZE).data, SIZE);
		})().catch(() => ({ color: "#e3e6eb", full: false }));
		plates.set(src, plate);
	}
	return plate;
}

let mask: IconMask = "off";
let watcher: MutationObserver | null = null;

function dress(image: HTMLImageElement) {
	const { src, alt } = image;
	image.style.setProperty("--icon-mask", silhouette(mask as "natural", alt));
	if (image.dataset.plate === src) return;
	image.dataset.plate = src;
	void plateFor(src).then(({ color, full }) => {
		if (image.src !== src) return;
		image.style.setProperty("--icon-plate", color);
		image.toggleAttribute("data-full", full);
	});
}
const dressAll = () => document.querySelectorAll<HTMLImageElement>(ICONS).forEach(dress);

/** Gives all the icons of the window that silhouette, and to the ones that come later. */
export function wearIconMask(next: IconMask) {
	mask = next;
	watcher?.disconnect();
	watcher = null;
	const root = document.documentElement;
	if (mask === "off") return root.removeAttribute("data-icon-mask");
	root.setAttribute("data-icon-mask", mask);
	dressAll();
	watcher = new MutationObserver(dressAll);
	watcher.observe(document.body, {
		childList: true,
		subtree: true,
		attributes: true,
		attributeFilter: ["src"]
	});
}
