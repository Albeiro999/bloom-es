// Flower silhouettes of the Bloom icons, in a 100×100 box: n soft petals around
// the center. All are scaled to the same area, so no icon looks bigger.

function flower(petals: number, depth: number, softness: number, turn = -90): string {
	const count = petals * 8;
	const lowest = Math.sqrt(softness);
	const radii = Array.from({ length: count }, (_, i) => {
		const wave = Math.cos((petals * Math.PI * i) / count) ** 2;
		const petal = (Math.sqrt(wave * (1 - softness) + softness) - lowest) / (1 - lowest);
		return 1 - depth + depth * petal;
	});
	const scale = 44.5 / Math.sqrt(radii.reduce((sum, r) => sum + r * r, 0) / count);
	const points = radii.map((r, i) => {
		const angle = (2 * Math.PI * i) / count + (turn * Math.PI) / 180;
		return [50 + scale * r * Math.cos(angle), 50 + scale * r * Math.sin(angle)];
	});
	const at = (i: number) => points[(i + count) % count];
	const xy = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;
	// Closed Catmull-Rom spline through the points.
	const curves = points.map((_, i) => {
		const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
		return `C${xy(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6)} ${xy(c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6)} ${xy(c[0], c[1])}`;
	});
	return `M${xy(points[0][0], points[0][1])}${curves.join("")}Z`;
}

/** Petal count and silhouette, by name. */
export const PETALS = {
	/** Four wide petals to the corners: documents and tools. */
	clover: { count: 4, path: flower(4, 0.2, 0.55, -45) },
	five: { count: 5, path: flower(5, 0.2, 0.4) },
	six: { count: 6, path: flower(6, 0.18, 0.4) },
	seven: { count: 7, path: flower(7, 0.17, 0.4) },
	eight: { count: 8, path: flower(8, 0.15, 0.4) },
	/** Bloom's own flower. */
	ten: { count: 10, path: flower(10, 0.13, 0.5) },
	daisy: { count: 12, path: flower(12, 0.13, 0.35) },
	sun: { count: 16, path: flower(16, 0.1, 0.25) }
} as const;

export type PetalShape = keyof typeof PETALS;
