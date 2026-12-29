export interface Point {
	x: number;
	y: number;
}

export type Shape =
	| { kind: "arrow" | "rectangle" | "blur"; from: Point; to: Point; color: string }
	| { kind: "text"; at: Point; text: string; color: string };

/** The rectangle between two corners, in whole pixels and inside the image. */
export function box(from: Point, to: Point, width: number, height: number) {
	const clamp = (value: number, max: number) => Math.min(max, Math.max(0, value));
	// Rounded outwards, so a blur leaves no sliver uncovered.
	const x = clamp(Math.floor(Math.min(from.x, to.x)), width);
	const y = clamp(Math.floor(Math.min(from.y, to.y)), height);
	return {
		x,
		y,
		width: clamp(Math.ceil(Math.max(from.x, to.x)), width) - x,
		height: clamp(Math.ceil(Math.max(from.y, to.y)), height) - y
	};
}

/** The two back corners of an arrow's head, whose tip is `to`. */
export function arrowHead(from: Point, to: Point, size: number): [Point, Point] {
	const angle = Math.atan2(to.y - from.y, to.x - from.x);
	const corner = (spread: number) => ({
		x: to.x - size * Math.cos(angle + spread),
		y: to.y - size * Math.sin(angle + spread)
	});
	return [corner(Math.PI / 6), corner(-Math.PI / 6)];
}

/** Side of a mosaic block for a blurred area of this size. */
export function mosaicBlock(width: number, height: number) {
	return Math.max(12, Math.ceil(Math.min(width, height) / 6));
}

export const textSize = (width: number) => Math.max(18, width / 45);

/** Replaces an area with flat blocks of their average color: it can't be undone from the file. */
function mosaic(ctx: CanvasRenderingContext2D, area: ReturnType<typeof box>) {
	const { x, y, width, height } = area;
	if (!width || !height) return;
	const pixels = ctx.getImageData(x, y, width, height);
	const { data } = pixels;
	const block = mosaicBlock(width, height);
	// The remainder is shared out: a thin last block would show what is under it.
	const columns = Math.max(1, Math.floor(width / block));
	const rows = Math.max(1, Math.floor(height / block));
	for (let row = 0; row < rows; row++) {
		for (let column = 0; column < columns; column++) {
			const left = Math.floor((column * width) / columns);
			const right = Math.floor(((column + 1) * width) / columns);
			const top = Math.floor((row * height) / rows);
			const bottom = Math.floor(((row + 1) * height) / rows);
			const sum = [0, 0, 0, 0];
			for (let j = top; j < bottom; j++) {
				for (let i = left; i < right; i++) {
					for (let c = 0; c < 4; c++) sum[c] += data[(j * width + i) * 4 + c];
				}
			}
			const count = (right - left) * (bottom - top);
			const average = sum.map((value) => Math.round(value / count));
			for (let j = top; j < bottom; j++) {
				for (let i = left; i < right; i++) data.set(average, (j * width + i) * 4);
			}
		}
	}
	ctx.putImageData(pixels, x, y);
}

/** The image with every shape on it, in the order they were made. */
export function drawShapes(
	ctx: CanvasRenderingContext2D,
	image: CanvasImageSource,
	shapes: Shape[],
	width: number,
	height: number
) {
	ctx.clearRect(0, 0, width, height);
	ctx.drawImage(image, 0, 0, width, height);
	const line = Math.max(3, width / 320);
	const edge = Math.max(1, line / 3);
	for (const shape of shapes) {
		if (shape.kind === "blur") {
			mosaic(ctx, box(shape.from, shape.to, width, height));
			continue;
		}
		// A thin outline, so it reads on any background.
		const outline = shape.color === "#000000" ? "rgba(255,255,255,0.8)" : "rgba(0,0,0,0.55)";
		ctx.lineJoin = "round";
		ctx.lineCap = "round";
		ctx.fillStyle = shape.color;
		if (shape.kind === "text") {
			ctx.font = `600 ${textSize(width)}px "Segoe UI", sans-serif`;
			ctx.textBaseline = "middle";
			ctx.strokeStyle = outline;
			ctx.lineWidth = edge * 2;
			ctx.strokeText(shape.text, shape.at.x, shape.at.y);
			ctx.fillText(shape.text, shape.at.x, shape.at.y);
			continue;
		}
		const { from, to } = shape;
		const path = new Path2D();
		let head: Path2D | null = null;
		if (shape.kind === "rectangle") {
			const area = box(from, to, width, height);
			path.rect(area.x, area.y, area.width, area.height);
		} else {
			const length = Math.hypot(to.x - from.x, to.y - from.y);
			const size = Math.min(line * 5, length);
			const [a, b] = arrowHead(from, to, size);
			path.moveTo(from.x, from.y);
			// The shaft ends inside the head, not past its tip.
			path.lineTo((a.x + b.x) / 2, (a.y + b.y) / 2);
			head = new Path2D();
			head.moveTo(to.x, to.y);
			head.lineTo(a.x, a.y);
			head.lineTo(b.x, b.y);
			head.closePath();
		}
		ctx.strokeStyle = outline;
		ctx.lineWidth = line + edge * 2;
		ctx.stroke(path);
		if (head) {
			ctx.lineWidth = edge * 2;
			ctx.stroke(head);
		}
		ctx.strokeStyle = shape.color;
		ctx.lineWidth = line;
		ctx.stroke(path);
		if (head) ctx.fill(head);
	}
}
