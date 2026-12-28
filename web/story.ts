// The way through the day: which hour each place of the page is, and where the two
// flowers are at each one.
import type { Pose } from "./world/world";

const clamp = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));

/** A place of the page: how far down it is, and its minute of the day. */
export interface Mark {
	at: number;
	minutes: number;
}

/** Between which two marks a height is, and how far from one to the other. */
export function between(marks: readonly Mark[], y: number) {
	const next = marks.findIndex(({ at }) => at > y);
	if (next === 0) return { from: 0, to: 0, share: 0 };
	if (next < 0) return { from: marks.length - 1, to: marks.length - 1, share: 0 };
	const [a, b] = [marks[next - 1], marks[next]];
	return { from: next - 1, to: next, share: (y - a.at) / (b.at - a.at) };
}

export function minutesAt(marks: readonly Mark[], y: number): number {
	const { from, to, share } = between(marks, y);
	return marks[from].minutes + (marks[to].minutes - marks[from].minutes) * share;
}

/** Standing up: lying down, a phone has the words on the left, as a wide screen does. */
const isPhone = (w: number, h: number) => w < 720 && h > 500;

/** The box of the word "Bloom", as wide as the screen lets it. */
export function wordBox(w: number, h: number): readonly [x: number, y: number, width: number] {
	const phone = isPhone(w, h);
	const width = phone ? Math.min(w * 0.94, h * 0.6) : Math.min(w * 0.77, h * 1.22, (h - 250) * 2.4);
	const y = phone ? Math.min(h * 0.15, Math.max(52, h - 560)) : Math.max(52, h * 0.075);
	return [(w - width) / 2, y, width];
}

type Spot = [x: number, y: number, size: number, more?: Partial<Pose>];

/** The size of the screen, and how much of it is free above the words. */
export interface Room {
	w: number;
	h: number;
	free: number;
}

/** Below the Island. */
const SKY = 46;

/** The flowers at each hour. Wide screens leave the words on the left; phones, below. */
function spots(id: string, { w, h, free }: Room): [Spot, Spot] {
	const phone = isPhone(w, h);
	const [x, y, wide] = wordBox(w, h);
	if (id === "inicio") {
		const o = (at: number): Spot => [
			x + (at / 1100) * wide,
			y + 0.16 * wide,
			wide * 0.106,
			{ behind: 1 }
		];
		return [o(449), o(675)];
	}
	const asleep = id === "noche" ? { open: 0.42, glow: 0.42 } : undefined;
	if (phone) {
		// The name of the flower goes under it.
		const under = id === "flores" ? 62 : 0;
		const unit = Math.max(0, Math.min(w * 0.3, (free - SKY - under) / 2.2));
		const middle = (SKY + free - under) / 2;
		if (id === "flores")
			return [
				[w * 0.5, middle, unit, { eye: 0 }],
				[w * 0.88, middle + unit * 0.7, unit * 0.26]
			];
		if (id === "descargar")
			return [
				[w * 0.2, h * 0.84, 0],
				[w * 0.8, h * 0.84, 0]
			];
		return [
			[w * 0.33, middle + unit * 0.12, unit * 0.8, asleep],
			[w * 0.71, middle - unit * 0.14, unit * (id === "musica" ? 0.8 : 0.56), asleep]
		];
	}
	const unit = Math.min(w * 0.17, h * 0.3, (h - 130) * 0.36);
	switch (id) {
		case "manana":
			return [
				[w * 0.71, h * 0.52, unit * 0.86],
				[w * 0.87, h * 0.4, unit * 0.52]
			];
		case "flores":
			return [
				[w * 0.73, h > 500 ? h * 0.43 : SKY + unit * 1.06, unit, { eye: 0 }],
				[w * 0.92, h * 0.76, unit * 0.36]
			];
		case "buscador":
			return [
				[w * 0.76, h * 0.62, unit * 0.62],
				[w * 0.88, h * 0.44, unit * 0.44]
			];
		case "musica":
			return [
				[w * 0.67, h * 0.5, unit * 0.6],
				[w * 0.87, h * 0.42, unit * 0.6]
			];
		case "ajustes": {
			// Behind the window of the Settings, showing at two of its corners.
			const right = w - Math.min(104, w * 0.044);
			const half = Math.min(560, h - 200) / 2;
			return w > 1240
				? [
						[right - 750 - unit * 0.2, h * 0.49 - half - unit * 0.14, unit * 0.5],
						[right - 60, h * 0.49 + half + unit * 0.22, unit * 0.5]
					]
				: [
						[w * 0.74, h * 0.5, unit * 0.86],
						[w * 0.88, h * 0.32, unit * 0.52]
					];
		}
		case "noche":
			return [
				[w * 0.7, h * 0.52, unit * 0.74, asleep],
				[w * 0.86, h * 0.4, unit * 0.5, asleep]
			];
		default:
			return [
				[w * 0.66, h * 0.4, unit * 0.62],
				[w * 0.88, h * 0.34, unit * 0.46]
			];
	}
}

const REST = { open: 1, turn: 0, behind: 0, glow: 0, eye: 1 };

const pose = ([x, y, size, more]: Spot): Pose => ({ x, y, size, ...REST, ...more });

/** Where the name of the flower goes at 9:10: how far down. */
export function underFlower(room: Room): number {
	const [[, y, size]] = spots("flores", room);
	return y + size * 1.1 + 6;
}

/** Where the flowers are on the way from one hour to the next. */
export function posesAt(
	ids: readonly string[],
	{ from, to, share }: ReturnType<typeof between>,
	rooms: readonly Room[]
): [Pose, Pose] {
	const [a, b] = [spots(ids[from], rooms[from]), spots(ids[to], rooms[to])];
	return [0, 1].map((i) => {
		// The second one leaves a little later, and both rest while an hour is read.
		const f = smooth((share - 0.2 - i * 0.07) / 0.53);
		const [p, q] = [pose(a[i]), pose(b[i])];
		const mixed = Object.fromEntries(
			Object.entries(p).map(([key, value]) => [key, value + (q[key as keyof Pose] - value) * f])
		) as unknown as Pose;
		// They go by the air, spinning once.
		mixed.y -= Math.sin(Math.PI * f) * rooms[from].h * 0.07;
		mixed.turn = f * Math.PI * 2 * (i ? 1 : -1);
		// On a phone their way goes over the words.
		if (isPhone(rooms[from].w, rooms[from].h)) mixed.size *= 1 - 0.7 * Math.sin(Math.PI * f);
		// Out of the word at once: the mountain stops hiding them as they take off.
		mixed.behind = p.behind && f < 0.12 ? 1 - f / 0.12 : q.behind;
		return mixed;
	}) as [Pose, Pose];
}
