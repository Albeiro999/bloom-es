import { PETALS, type PetalShape } from "./bloomIcons/petals";

export const GARDEN_KEY = "island-focus-garden";
const KEPT_DAYS = 56;

/** Local date "YYYY-MM-DD" -> flowers completed. */
export type GardenLog = Record<string, number>;

const clamp = (value: number) => (value > 0 ? Math.min(value, 1) : 0);

function ease(progress: number, from: number, to: number): number {
	const x = clamp((progress - from) / (to - from));
	return x * x * (3 - 2 * x);
}

export function flowerStage(progress: number): { stem: number; leaf: number; open: number } {
	const p = clamp(progress);
	return {
		stem: ease(p, 0, 0.35),
		leaf: ease(p, 0.2, 0.5),
		// Rounding must not finish the flower before the block is over.
		open: p === 1 ? 1 : Math.min(ease(p, 0.35, 1), 0.999999)
	};
}

export function dayKey(date: Date): string {
	const two = (value: number) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function parseGarden(value: string | null): GardenLog {
	const log: GardenLog = {};
	try {
		const data: unknown = JSON.parse(value ?? "{}");
		if (!data || typeof data !== "object" || Array.isArray(data)) return log;
		for (const [key, count] of Object.entries(data)) {
			if (/^\d{4}-\d{2}-\d{2}$/.test(key) && Number.isInteger(count) && (count as number) > 0)
				log[key] = count as number;
		}
	} catch {
		/* not JSON */
	}
	return log;
}

export function addFlower(log: GardenLog, date: Date): GardenLog {
	const oldest = dayKey(
		new Date(date.getFullYear(), date.getMonth(), date.getDate() - KEPT_DAYS + 1)
	);
	const today = dayKey(date);
	const next: GardenLog = { ...log, [today]: (log[today] ?? 0) + 1 };
	return Object.fromEntries(Object.entries(next).filter(([key]) => key >= oldest));
}

export function weekOf(log: GardenLog, today: Date, mondayFirst = false) {
	const start = today.getDate() - ((today.getDay() + (mondayFirst ? 6 : 0)) % 7);
	const now = dayKey(today);
	return Array.from({ length: 7 }, (_, i) => {
		const date = new Date(today.getFullYear(), today.getMonth(), start + i);
		const key = dayKey(date);
		return { key, date, count: log[key] ?? 0, isToday: key === now, isFuture: key > now };
	});
}

export function readGarden(): GardenLog {
	try {
		return parseGarden(localStorage.getItem(GARDEN_KEY));
	} catch {
		return {};
	}
}

export function recordFlower(date = new Date()): GardenLog {
	const log = addFlower(readGarden(), date);
	try {
		localStorage.setItem(GARDEN_KEY, JSON.stringify(log));
	} catch {
		/* storage unavailable */
	}
	return log;
}

const COLORS: [string, string][] = [
	["#ff9ac1", "#e0487f"],
	["#ffd36e", "#ff8a3d"],
	["#c3a6ff", "#7c5cf0"],
	["#8fd3ff", "#3b82f6"],
	["#ffb199", "#f0524f"],
	["#a8e6b0", "#2fae83"]
];

export function flowerLook(seed: number | string): {
	shape: PetalShape;
	colors: [string, string];
} {
	// FNV-1a
	let hash = 2166136261;
	for (const char of String(seed)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
	const shapes = Object.keys(PETALS) as PetalShape[];
	return {
		shape: shapes[hash % shapes.length],
		colors: COLORS[(hash >>> 8) % COLORS.length]
	};
}
