import { beforeEach, describe, expect, test } from "bun:test";

const saved = new Map<string, string>();
globalThis.localStorage = {
	getItem: (key: string) => saved.get(key) ?? null,
	setItem: (key: string, value: string) => void saved.set(key, value)
} as unknown as Storage;

const {
	AMBIENT_KEY,
	DUCKED_GAIN,
	SOUNDS,
	createAmbient,
	gainOf,
	isAudible,
	noise,
	parseMix,
	sprinkle,
	startAmbient
} = await import("../src/ambientAudio");

/** The same "random" numbers each time. */
function seeded(seed = 1) {
	return () => {
		seed = (seed * 48271) % 2147483647;
		return seed / 2147483647;
	};
}
const rms = (samples: Float32Array) =>
	Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
/** How much it changes from one sample to the next: the higher, the brighter. */
const roughness = (samples: Float32Array) => rms(samples.map((x, i) => x - (samples[i - 1] ?? x)));

beforeEach(() => saved.clear());

describe("parseMix", () => {
	test("starts with rain, so that play is heard", () => {
		for (const value of [null, "{", "null", "7"]) {
			const mix = parseMix(value);
			expect(Object.keys(mix.levels)).toEqual([...SOUNDS]);
			expect(isAudible(mix)).toBe(true);
			expect(mix.withTimer).toBe(false);
		}
	});
	test("clamps the levels and drops what is not one", () => {
		const mix = parseMix('{"master":9,"levels":{"wind":-1,"cafe":0.3,"pink":"1","x":1}}');
		expect(mix.master).toBe(1);
		expect(mix.levels).toEqual({ rain: 0, brown: 0, pink: 0, wind: 0, cafe: 0.3, focus40: 0 });
	});
});

describe("noise", () => {
	test("each color is as loud as the others, and duller than the one before", () => {
		const [white, pink, brown] = (["white", "pink", "brown"] as const).map((kind) =>
			noise(kind, 48_000, seeded())
		);
		for (const samples of [white, pink, brown]) {
			expect(samples).toHaveLength(48_000);
			expect(rms(samples)).toBeCloseTo(0.2, 3);
			expect(samples.every((x) => Math.abs(x) < 1)).toBe(true);
		}
		expect(roughness(white)).toBeGreaterThan(roughness(pink));
		expect(roughness(pink)).toBeGreaterThan(roughness(brown));
	});
	test("the loop has no click where it starts again", () => {
		const samples = noise("brown", 48_000, seeded(7));
		const biggest = Math.max(...samples.slice(1).map((x, i) => Math.abs(x - samples[i])));
		expect(Math.abs(samples[0] - samples[samples.length - 1])).toBeLessThanOrEqual(biggest * 1.5);
	});
	test("sprinkle adds sounds that die out, within the same length", () => {
		const options = { perSecond: 1, from: 2000, to: 3000, decay: 0.01, gain: 0.1 };
		const samples = sprinkle(new Float32Array(48_000), 48_000, options, seeded());
		expect(samples).toHaveLength(48_000);
		const loud = samples.filter((x) => Math.abs(x) > 0.001).length;
		expect(loud).toBeGreaterThan(100);
		expect(loud).toBeLessThan(4000);
	});
});

describe("ambient", () => {
	const setup = () => {
		const log: string[] = [];
		const ambient = createAmbient(() => {
			log.push("start");
			return {
				set: (mix, ducked) => void log.push(`set ${mix.master}${ducked ? " ducked" : ""}`),
				stop: () => void log.push("stop")
			};
		});
		return { ambient, log };
	};

	test("opens the audio on play and frees it on pause", () => {
		const { ambient, log } = setup();
		ambient.setMix({ master: 0.4 });
		expect(log).toEqual([]);
		ambient.setPlaying(true);
		ambient.setPlaying(false);
		expect(log).toEqual(["start", "set 0.4", "stop"]);
	});
	test("keeps no audio open when nothing would be heard", () => {
		const { ambient, log } = setup();
		ambient.setPlaying(true);
		ambient.setMix({ master: 0 });
		expect(log.at(-1)).toBe("stop");
		ambient.setMix({ master: 0.2 });
		expect(log.slice(-2)).toEqual(["start", "set 0.2"]);
	});
	test("goes down with music, without starting on its own", () => {
		const { ambient, log } = setup();
		ambient.follow({ ducked: true, focusRunning: false });
		expect(log).toEqual([]);
		ambient.setPlaying(true);
		expect(log.at(-1)).toBe("set 0.5 ducked");
		ambient.follow({ ducked: false, focusRunning: false });
		expect(log.at(-1)).toBe("set 0.5");
	});
	test("follows the timer only when asked to", () => {
		const { ambient } = setup();
		const focus = (focusRunning: boolean) => ambient.follow({ ducked: false, focusRunning });
		focus(true);
		expect(ambient.get().playing).toBe(false);
		// Turned on in the middle of a block, it starts.
		ambient.setMix({ withTimer: true });
		expect(ambient.get().playing).toBe(true);
		focus(false);
		expect(ambient.get().playing).toBe(false);
		focus(true);
		expect(ambient.get().playing).toBe(true);
		// Paused by hand, the block does not start it again.
		ambient.setPlaying(false);
		focus(true);
		expect(ambient.get().playing).toBe(false);
	});
	test("remembers the mix, never that it was playing", () => {
		const { ambient } = setup();
		ambient.setPlaying(true);
		ambient.setMix({ master: 0.3, withTimer: true });
		expect(JSON.parse(saved.get(AMBIENT_KEY)!).master).toBe(0.3);
		const again = setup().ambient.get();
		expect(again.mix.master).toBe(0.3);
		expect(again.playing).toBe(false);
	});
	test("tells who listens, until it stops listening", () => {
		const { ambient } = setup();
		let calls = 0;
		const leave = ambient.subscribe(() => calls++);
		ambient.setPlaying(true);
		leave();
		ambient.setPlaying(false);
		expect(calls).toBe(1);
	});
});

test("the six sounds are wired to the output and the context is closed", () => {
	class Param {
		value = 0;
		setTargetAtTime(value: number) {
			this.value = value;
		}
	}
	const made: Record<string, number> = {};
	const contexts: FakeContext[] = [];
	const node = (kind: string) => {
		made[kind] = (made[kind] ?? 0) + 1;
		const params = { gain: new Param(), frequency: new Param(), Q: new Param() };
		const limits = { threshold: new Param(), ratio: new Param() };
		return { ...params, ...limits, connect() {}, start() {} };
	};
	class FakeContext {
		sampleRate = 3000;
		currentTime = 0;
		state = "suspended";
		destination = {};
		closed = 0;
		resumed = 0;
		gains: { gain: Param }[] = [];
		constructor() {
			contexts.push(this);
		}
		resume = async () => void this.resumed++;
		close = async () => void this.closed++;
		createGain() {
			const gain = node("gain");
			this.gains.push(gain);
			return gain;
		}
		createBiquadFilter = () => node("filter");
		createOscillator = () => node("oscillator");
		createBufferSource = () => node("source");
		createDynamicsCompressor = () => node("limiter");
		createBuffer = (_: number, length: number) => ({
			getChannelData: () => new Float32Array(length)
		});
	}
	Object.assign(globalThis, { AudioContext: FakeContext, AudioParam: Param });

	const engine = startAmbient();
	const [ctx] = contexts;
	expect(ctx.resumed).toBe(1);
	const mix = parseMix('{"master":0.5,"levels":{"brown":1}}');
	engine.set(mix, true);
	// Only what is heard is made.
	expect(made.source).toBe(1);
	const [, duck, master] = ctx.gains;
	expect(duck.gain.value).toBe(DUCKED_GAIN);
	expect(master.gain.value).toBe(gainOf(0.5));
	for (const sound of SOUNDS) mix.levels[sound] = 1;
	engine.set(mix, false);
	engine.set(mix, false);
	expect(made.source).toBe(8);
	expect(duck.gain.value).toBe(1);
	engine.stop();
	expect(ctx.closed).toBe(1);
});
