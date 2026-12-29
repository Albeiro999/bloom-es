import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
	MOTION_PROFILES,
	applyMotionProfile,
	isStill,
	motionReduced,
	motionVariables,
	parseMotionProfile,
	springAt,
	springCss,
	springsOf,
	type MotionProfile,
	type Spring
} from "../src/motion";

const MOVING = MOTION_PROFILES.filter((profile) => !isStill(profile));
const springs = (profile: MotionProfile) =>
	springsOf(profile) as unknown as Record<"box" | "radius" | "pop", Spring>;
const zeta = ({ stiffness, damping }: Spring) => damping / (2 * Math.sqrt(stiffness));
/** The furthest a spring goes. */
const peak = (spring: Spring) =>
	Math.max(...Array.from({ length: 1500 }, (_, ms) => springAt(spring, ms / 500)));

const page = () => {
	const attributes = new Map<string, string>();
	const variables = new Map<string, string>();
	return {
		attributes,
		variables,
		getAttribute: (name: string) => attributes.get(name) ?? null,
		setAttribute: (name: string, value: string) => void attributes.set(name, value),
		style: { setProperty: (name: string, value: string) => void variables.set(name, value) }
	};
};
const globals = globalThis as Record<string, unknown>;
const before = { document: globals.document, matchMedia: globals.matchMedia };
afterEach(() => void Object.assign(globals, before));

describe("parseMotionProfile", () => {
	test("anything unknown is how Bloom comes", () => {
		for (const profile of MOTION_PROFILES) expect(parseMotionProfile(profile)).toBe(profile);
		for (const raw of [null, undefined, "", "fast", 3, "toString"])
			expect(parseMotionProfile(raw)).toBe("normal");
	});
});

describe("springsOf", () => {
	test("normal is the spring the Island always had", () => {
		expect(springs("normal").box).toEqual({ type: "spring", stiffness: 400, damping: 31, mass: 1 });
	});

	test("the corners go at the frequency of the box, and never past the end", () => {
		for (const profile of MOVING) {
			const { box, radius } = springs(profile);
			expect(radius.stiffness).toBe(box.stiffness);
			expect(peak(radius)).toBeLessThanOrEqual(1.0001);
		}
	});

	test("each profile bounces what it says", () => {
		const bounce = Object.fromEntries(
			MOVING.map((profile) => [profile, peak(springs(profile).box)])
		);
		expect(bounce["playful-spring"]).toBeGreaterThan(1.08);
		expect(bounce["crisp-apple"]).toBeLessThan(1.01);
		expect(bounce["snappy-pro"]).toBeLessThan(1.001);
		expect(bounce["silk-slow"]).toBeLessThanOrEqual(1.0001);
		for (const profile of MOVING) expect(zeta(springs(profile).box)).toBeGreaterThan(0.5);
	});

	test("snappy arrives first, and silk last", () => {
		const ms = (profile: MotionProfile) => springCss(springs(profile).box).ms;
		for (const profile of MOVING) {
			if (profile !== "snappy-pro") expect(ms(profile)).toBeGreaterThan(ms("snappy-pro"));
			if (profile !== "silk-slow") expect(ms(profile)).toBeLessThan(ms("silk-slow"));
			expect(ms(profile)).toBeLessThan(1000);
		}
	});

	test("without motion, everything is there at once", () => {
		for (const profile of ["zero-motion", "off"] as const)
			for (const transition of Object.values(springsOf(profile)))
				expect(transition).toEqual({ duration: 0 });
	});
});

describe("CSS", () => {
	test("no motion does not turn on the transitions of what had none", () => {
		const css = readFileSync(path.join(import.meta.dir, "../src/components/Motion.css"), "utf8");
		expect(css).toContain("transition: none !important");
		expect(css).not.toContain("transition-duration");
	});

	test("the curve is the same spring, from 0 to 1", () => {
		for (const profile of MOVING) {
			const { box } = springs(profile);
			const { easing, ms } = springCss(box);
			const points = easing.slice("linear(".length, -1).split(", ").map(Number);
			expect(points[0]).toBe(0);
			expect(points.at(-1)).toBe(1);
			points
				.slice(0, -1)
				.forEach((point, i) =>
					expect(point).toBeCloseTo(springAt(box, (ms * i) / (points.length - 1) / 1000), 3)
				);
		}
	});

	test("without motion there is the same, and it takes no time", () => {
		const still = motionVariables("off");
		expect(still).toEqual(motionVariables("zero-motion"));
		expect(still["--motion-box-time"]).toBe("0ms");
		expect(still["--motion-rate"]).toBe("0");
		expect(Object.keys(still)).toEqual(Object.keys(motionVariables("normal")));
	});

	test("the page says the profile, with one name for no motion", () => {
		const root = page();
		applyMotionProfile("snappy-pro", root as never);
		expect(root.attributes.get("data-motion")).toBe("snappy-pro");
		expect(root.variables.get("--motion-box")).toStartWith("linear(0, ");
		applyMotionProfile("off", root as never);
		expect(root.attributes.get("data-motion")).toBe("zero-motion");
	});

	test("nothing moves when Windows or Bloom say so", () => {
		const root = page();
		let windows = false;
		Object.assign(globals, {
			document: { documentElement: root },
			matchMedia: () => ({ matches: windows })
		});
		applyMotionProfile("normal", root as never);
		expect(motionReduced()).toBe(false);
		applyMotionProfile("zero-motion", root as never);
		expect(motionReduced()).toBe(true);
		applyMotionProfile("normal", root as never);
		windows = true;
		expect(motionReduced()).toBe(true);
	});
});
