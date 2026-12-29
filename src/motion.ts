/**
 * How Bloom moves. A profile is a spring, told by how much it bounces and how
 * long a swing takes, for Framer Motion (`springsOf`) and for CSS (`--motion-*`).
 * Everything it moves goes by transform, opacity, or a box that is drawn anyway:
 * no animated blur, no `layoutId`.
 */
import type { Transition } from "framer-motion";

/** `normal` is how Bloom comes, and `off` the same as `zero-motion`. */
export const MOTION_PROFILES = [
	"normal",
	"crisp-apple",
	"playful-spring",
	"snappy-pro",
	"silk-slow",
	"zero-motion",
	"off"
] as const;
export type MotionProfile = (typeof MOTION_PROFILES)[number];

export const MOTION_KEY = "bloom-motion-profile";

export function parseMotionProfile(raw: unknown): MotionProfile {
	return MOTION_PROFILES.find((profile) => profile === raw) ?? "normal";
}

export const isStill = (profile: MotionProfile) => profile === "zero-motion" || profile === "off";

interface Feel {
	/** The damping ratio: from 1 on it does not bounce. */
	zeta: number;
	/** What a whole swing would take without damping, in seconds. */
	response: number;
	/** What the times written by hand are multiplied by. */
	rate: number;
}

const FEELS: Record<Exclude<MotionProfile, "zero-motion" | "off">, Feel> = {
	// The one the Island always had: stiffness 400 and damping 31.
	normal: { zeta: 0.775, response: Math.PI / 10, rate: 1 },
	"crisp-apple": { zeta: 0.86, response: 0.32, rate: 0.9 },
	"playful-spring": { zeta: 0.58, response: 0.4, rate: 1.1 },
	"snappy-pro": { zeta: 0.95, response: 0.2, rate: 0.6 },
	"silk-slow": { zeta: 1, response: 0.62, rate: 1.7 }
};

export interface Spring {
	type: "spring";
	stiffness: number;
	damping: number;
	mass: 1;
}

const spring = (zeta: number, response: number): Spring => {
	const frequency = (2 * Math.PI) / response;
	return {
		type: "spring",
		stiffness: Math.round(frequency ** 2 * 100) / 100,
		damping: Math.round(2 * zeta * frequency * 100) / 100,
		mass: 1
	};
};

/** The springs of a profile, by what they move. */
export interface Springs {
	/** Width, height and position of the Island, the Dock and the panels. */
	box: Transition;
	/** Their corners: they go with the box, but never past the end (a radius cannot be negative). */
	radius: Transition;
	/** What is small: badges, dots, icons. */
	pop: Transition;
	/** Opacity. */
	fade: Transition;
}

const STILL: Springs = {
	box: { duration: 0 },
	radius: { duration: 0 },
	pop: { duration: 0 },
	fade: { duration: 0 }
};

const shape = ({ zeta, response }: Feel) => ({
	box: spring(zeta, response),
	radius: spring(Math.max(1, zeta), response),
	pop: spring(Math.max(0.5, zeta - 0.1), response * 0.9)
});

export function springsOf(profile: MotionProfile): Springs {
	if (isStill(profile)) return STILL;
	const feel = FEELS[profile as keyof typeof FEELS];
	return { ...shape(feel), fade: { duration: Math.round(200 * feel.rate) / 1000 } };
}

/** How far a spring that goes from 0 to 1 has got after `t` seconds. */
export function springAt({ stiffness, damping }: Spring, t: number): number {
	const frequency = Math.sqrt(stiffness);
	const zeta = damping / (2 * frequency);
	if (zeta > 0.9999) return 1 - Math.exp(-frequency * t) * (1 + frequency * t);
	const swing = frequency * Math.sqrt(1 - zeta ** 2);
	return (
		1 -
		Math.exp(-zeta * frequency * t) *
			(Math.cos(swing * t) + ((zeta * frequency) / swing) * Math.sin(swing * t))
	);
}

/** The same spring for CSS: its `linear()` curve and what it takes to rest, in ms. */
export function springCss(of: Spring): { easing: string; ms: number } {
	let ms = 0;
	for (let t = 0; t <= 3000; t += 4) if (Math.abs(1 - springAt(of, t / 1000)) > 0.002) ms = t + 4;
	const steps = 32;
	const points = Array.from({ length: steps + 1 }, (_, i) =>
		i === steps ? 1 : Number(springAt(of, (ms * i) / steps / 1000).toFixed(4))
	);
	return { easing: `linear(${points.join(", ")})`, ms };
}

/** What CSS needs of a profile. `--motion-rate` is for the times written by hand:
 * `calc(240ms * var(--motion-rate, 1))`. */
export function motionVariables(profile: MotionProfile): Record<string, string> {
	const still = isStill(profile);
	const feel = FEELS[still ? "normal" : (profile as keyof typeof FEELS)];
	const curves = Object.entries(shape(feel)).flatMap(([name, of]) => {
		const { easing, ms } = springCss(of);
		return [
			[`--motion-${name}`, still ? "linear" : easing],
			// Not 0: the ones that wait for `transitionend` would wait forever.
			[`--motion-${name}-time`, still ? "0.01ms" : `${ms}ms`]
		];
	});
	return {
		...Object.fromEntries(curves),
		"--motion-fade-time": still ? "0.01ms" : `${Math.round(200 * feel.rate)}ms`,
		"--motion-rate": still ? "0" : String(feel.rate)
	};
}

/** Marks the page with the profile: `data-motion` (never `off`: it is `zero-motion`) and `--motion-*`. */
export function applyMotionProfile(profile: MotionProfile, root = document.documentElement) {
	root.setAttribute("data-motion", isStill(profile) ? "zero-motion" : profile);
	for (const [name, value] of Object.entries(motionVariables(profile)))
		root.style.setProperty(name, value);
}

/** Whether nothing should move, by what Windows or Bloom say. */
export const motionReduced = () =>
	document.documentElement.getAttribute("data-motion") === "zero-motion" ||
	matchMedia("(prefers-reduced-motion: reduce)").matches;
