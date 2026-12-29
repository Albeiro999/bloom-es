import { useEffect, useState } from "react";

/** Petal colors taken from an icon's pixels: its most present vivid color, light
 * and deep. Null for grey icons. Pure, so it can be tested. */
export function vividPair(pixels: Uint8ClampedArray): [string, string] | null {
	const HUES = 24;
	const weight = new Array<number>(HUES).fill(0);
	const sum = Array.from({ length: HUES }, () => [0, 0, 0]);
	for (let i = 0; i < pixels.length; i += 4) {
		const [r, g, b, alpha] = [pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3]];
		const max = Math.max(r, g, b);
		const chroma = max - Math.min(r, g, b);
		if (alpha < 128 || chroma < 40) continue;
		const sector =
			max === r
				? ((g - b) / chroma + 6) % 6
				: max === g
					? (b - r) / chroma + 2
					: (r - g) / chroma + 4;
		const hue = Math.floor((sector / 6) * HUES) % HUES;
		weight[hue] += chroma;
		sum[hue][0] += r * chroma;
		sum[hue][1] += g * chroma;
		sum[hue][2] += b * chroma;
	}
	const best = weight.indexOf(Math.max(...weight));
	// Too little color to speak of: a grey icon with a speck on it.
	if (weight[best] < pixels.length * 0.4) return null;
	const color = `rgb(${sum[best].map((total) => Math.round(total / weight[best])).join(" ")})`;
	// Same lightness for every program, whatever the icon's own.
	return [`oklch(from ${color} 0.76 min(c, 0.16) h)`, `oklch(from ${color} 0.55 min(c, 0.19) h)`];
}

const cache = new Map<string, Promise<[string, string] | null>>();

function readColors(src: string): Promise<[string, string] | null> {
	let pending = cache.get(src);
	if (!pending) {
		pending = (async () => {
			const image = new Image();
			image.crossOrigin = "anonymous";
			image.src = src;
			await image.decode();
			const canvas = document.createElement("canvas");
			canvas.width = canvas.height = 32;
			const context = canvas.getContext("2d", { willReadFrequently: true });
			if (!context) return null;
			context.drawImage(image, 0, 0, 32, 32);
			return vividPair(context.getImageData(0, 0, 32, 32).data);
		})().catch(() => null);
		cache.set(src, pending);
	}
	return pending;
}

/** Colors of a program's real icon; null until they are known, or if it has none. */
export function useIconColors(src: string | null | undefined): [string, string] | null {
	const [colors, setColors] = useState<[string, string] | null>(null);
	useEffect(() => {
		setColors(null);
		if (!src) return;
		let current = true;
		void readColors(src).then((found) => current && setColors(found));
		return () => {
			current = false;
		};
	}, [src]);
	return colors;
}
