export interface View {
	scale: number;
	/** Offset of the picture's center from the viewer's, in CSS px. */
	x: number;
	y: number;
}

export interface Size {
	width: number;
	height: number;
}

export const MIN_SCALE = 0.25;
export const MAX_SCALE = 8;

/** Zooms keeping what is under `point` (from the viewer's center) where it is. */
export function zoomAt(view: View, factor: number, point: { x: number; y: number }): View {
	const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, view.scale * factor));
	const by = scale / view.scale;
	return { scale, x: point.x - (point.x - view.x) * by, y: point.y - (point.y - view.y) * by };
}

/** Moves the picture, never past its own edges: one that fits stays centered. */
export function panBy(view: View, dx: number, dy: number, picture: Size, box: Size): View {
	const clamp = (value: number, side: number, room: number) => {
		const most = Math.max(0, (side * view.scale - room) / 2);
		return Math.min(most, Math.max(-most, value));
	};
	return {
		scale: view.scale,
		x: clamp(view.x + dx, picture.width, box.width),
		y: clamp(view.y + dy, picture.height, box.height)
	};
}

/** The scale that shows the whole picture, without enlarging a small one. */
export function fitScale(picture: Size, box: Size): number {
	return Math.min(1, box.width / picture.width, box.height / picture.height);
}

export function readableSize(bytes: number): {
	value: number;
	unit: "byte" | "kilobyte" | "megabyte" | "gigabyte";
} {
	if (bytes < 1024) return { value: bytes, unit: "byte" };
	if (bytes < 1024 ** 2) return { value: bytes / 1024, unit: "kilobyte" };
	if (bytes < 1024 ** 3) return { value: bytes / 1024 ** 2, unit: "megabyte" };
	return { value: bytes / 1024 ** 3, unit: "gigabyte" };
}

export function pageAfter(page: number, by: number, total: number): number {
	return Math.max(1, Math.min(total, page + by));
}
