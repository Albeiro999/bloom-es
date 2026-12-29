// Background sounds made on the spot with Web Audio: no files and no network. It lives
// outside the panel, so the sound goes on with the Island folded.

export const SOUNDS = ["rain", "brown", "pink", "wind", "cafe", "focus40"] as const;
export type AmbientSound = (typeof SOUNDS)[number];

export interface AmbientMix {
	/** 0..1, like each level. */
	master: number;
	levels: Record<AmbientSound, number>;
	/** Plays with the focus blocks of the timer. */
	withTimer: boolean;
}

export const AMBIENT_KEY = "island-ambient";
/** What is left of the volume while music plays. */
export const DUCKED_GAIN = 0.2;

const clampLevel = (value: unknown, otherwise: number) =>
	typeof value === "number" && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : otherwise;

export function parseMix(value: string | null): AmbientMix {
	let saved: { master?: unknown; levels?: Record<string, unknown>; withTimer?: unknown } = {};
	try {
		saved = JSON.parse(value ?? "{}") ?? {};
	} catch {
		/* not JSON: the defaults */
	}
	return {
		master: clampLevel(saved.master, 0.5),
		levels: Object.fromEntries(
			SOUNDS.map((sound) => [
				sound,
				clampLevel(saved.levels?.[sound], sound === "rain" && !saved.levels ? 0.6 : 0)
			])
		) as Record<AmbientSound, number>,
		withTimer: saved.withTimer === true
	};
}

/** Whether something would be heard: if not, no audio is kept open. */
export const isAudible = (mix: AmbientMix) =>
	mix.master > 0 && SOUNDS.some((sound) => mix.levels[sound] > 0);

/** The ear hears volume in proportions: half the slider is a quarter of the gain. */
export const gainOf = (level: number) => level * level;

type Random = () => number;
export type Noise = "white" | "pink" | "brown";

/** Noise with the same loudness (RMS 0.2) whatever its color, ready to be looped. */
export function noise(kind: Noise, length: number, random: Random = Math.random): Float32Array {
	// The end is mixed into the start, so the loop has no click.
	const fade = Math.min(2048, length >> 1);
	const raw = new Float32Array(length + fade);
	const pink = [0, 0, 0];
	let brown = 0;
	for (let i = 0; i < raw.length; i++) {
		const white = random() * 2 - 1;
		if (kind === "white") raw[i] = white;
		else if (kind === "brown") raw[i] = brown = (brown + 0.02 * white) / 1.02;
		else {
			// Paul Kellet's economy filter: 3 dB less per octave.
			pink[0] = 0.99765 * pink[0] + white * 0.099046;
			pink[1] = 0.963 * pink[1] + white * 0.2965164;
			pink[2] = 0.57 * pink[2] + white * 1.0526913;
			raw[i] = pink[0] + pink[1] + pink[2] + white * 0.1848;
		}
	}
	const out = raw.slice(0, length);
	for (let i = 0; i < fade; i++) {
		const angle = ((i / fade) * Math.PI) / 2;
		out[i] = raw[i] * Math.sin(angle) + raw[length + i] * Math.cos(angle);
	}
	const mean = out.reduce((sum, x) => sum + x, 0) / length;
	const rms = Math.sqrt(out.reduce((sum, x) => sum + (x - mean) ** 2, 0) / length) || 1;
	return out.map((x) => ((x - mean) / rms) * 0.2);
}

/** Adds short sounds that ring out (drops, cups) at random moments, around the loop too. */
export function sprinkle(
	samples: Float32Array,
	rate: number,
	{
		perSecond,
		from,
		to,
		decay,
		gain
	}: { perSecond: number; from: number; to: number; decay: number; gain: number },
	random: Random = Math.random
): Float32Array {
	const count = Math.round((samples.length / rate) * perSecond);
	const length = Math.min(samples.length, Math.round(decay * 6 * rate));
	for (let n = 0; n < count; n++) {
		const start = Math.floor(random() * samples.length);
		const step = (2 * Math.PI * (from + random() * (to - from))) / rate;
		const loud = gain * (0.2 + 0.8 * random());
		for (let i = 0; i < length; i++)
			samples[(start + i) % samples.length] +=
				loud * Math.sin(step * i) * Math.exp(-i / rate / decay);
	}
	return samples;
}

export interface AmbientEngine {
	set(mix: AmbientMix, ducked: boolean): void;
	/** Frees the sound card at once. */
	stop(): void;
}

export function startAmbient(): AmbientEngine {
	const ctx = new AudioContext({ latencyHint: "playback" });
	// Started by the timer and not by a click, it can begin suspended.
	if (ctx.state === "suspended") void ctx.resume().catch(console.error);

	const gain = (value: number, to: AudioNode) => {
		const node = ctx.createGain();
		node.gain.value = value;
		node.connect(to);
		return node;
	};
	const filter = (type: BiquadFilterType, frequency: number, q: number, to: AudioNode) => {
		const node = ctx.createBiquadFilter();
		node.type = type;
		node.frequency.value = frequency;
		node.Q.value = q;
		node.connect(to);
		return node;
	};
	const wave = (frequency: number, to: AudioNode | AudioParam) => {
		const node = ctx.createOscillator();
		node.frequency.value = frequency;
		// The two kinds of target are separate overloads.
		if (to instanceof AudioParam) node.connect(to);
		else node.connect(to);
		node.start();
	};
	/** A slow swing of `depth` around the value the parameter has. */
	const swing = (param: AudioParam, frequency: number, depth: number) => {
		const node = ctx.createGain();
		node.gain.value = depth;
		node.connect(param);
		wave(frequency, node);
	};
	const loop = (samples: Float32Array, to: AudioNode) => {
		const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
		buffer.getChannelData(0).set(samples);
		const node = ctx.createBufferSource();
		node.buffer = buffer;
		node.loop = true;
		node.connect(to);
		node.start();
	};
	const seconds = (length: number) => Math.round(length * ctx.sampleRate);

	// Several sounds at full volume add up to more than the card can play.
	const limiter = ctx.createDynamicsCompressor();
	limiter.threshold.value = -6;
	limiter.ratio.value = 20;
	// It raises the volume by itself, past the top: brought back down.
	limiter.connect(gain(0.4, ctx.destination));
	const duck = gain(1, limiter);
	const master = gain(0, duck);

	const build: Record<AmbientSound, (to: AudioNode) => void> = {
		pink: (to) => loop(noise("pink", seconds(8)), to),
		brown: (to) => loop(noise("brown", seconds(8)), gain(1.6, to)),
		rain: (to) => {
			const drops = { perSecond: 45, from: 1800, to: 5200, decay: 0.006, gain: 0.5 };
			const falling = sprinkle(noise("pink", seconds(9)), ctx.sampleRate, drops);
			loop(falling, filter("highpass", 500, 0.5, filter("lowpass", 9000, 0.5, gain(1.5, to))));
		},
		wind: (to) => {
			const gusts = gain(1.6, to);
			const band = filter("bandpass", 420, 1.1, gusts);
			// Two swings that never meet, so that no gust is like the one before.
			swing(band.frequency, 0.07, 200);
			swing(band.frequency, 0.19, 70);
			swing(gusts.gain, 0.11, 0.9);
			loop(noise("pink", seconds(8)), band);
		},
		cafe: (to) => {
			const room = filter("lowpass", 3600, 0.5, gain(1.8, to));
			// Voices without words: bands where speech is, each rising and falling on its own.
			for (const [frequency, pace] of [
				[320, 0.43],
				[560, 0.71],
				[1150, 0.97]
			]) {
				const voice = gain(0.9, room);
				swing(voice.gain, pace, 0.35);
				swing(voice.gain, pace * 3.7, 0.25);
				loop(noise("pink", seconds(7)), filter("bandpass", frequency, 1.6, voice));
			}
			const cups = { perSecond: 0.5, from: 2100, to: 3400, decay: 0.05, gain: 0.07 };
			loop(sprinkle(new Float32Array(seconds(19)), ctx.sampleRate, cups), room);
		},
		focus40: (to) => {
			// 40 Hz alone is below what a laptop can play: a soft tone that pulses 40 times.
			const pulse = gain(0.12, to);
			swing(pulse.gain, 40, 0.12);
			wave(220, pulse);
		}
	};

	const channels = new Map<AmbientSound, GainNode>();
	return {
		set(mix, ducked) {
			const ramp = (param: AudioParam, value: number, time: number) =>
				param.setTargetAtTime(value, ctx.currentTime, time);
			ramp(master.gain, gainOf(mix.master), 0.08);
			ramp(duck.gain, ducked ? DUCKED_GAIN : 1, 0.5);
			for (const sound of SOUNDS) {
				let channel = channels.get(sound);
				// Made the first time it is heard: noise takes a moment to compute.
				if (!channel && mix.levels[sound] > 0) {
					channel = gain(0, master);
					channels.set(sound, channel);
					build[sound](channel);
				}
				if (channel) ramp(channel.gain, gainOf(mix.levels[sound]), 0.08);
			}
		},
		stop: () => void ctx.close().catch(console.error)
	};
}

export interface AmbientState {
	playing: boolean;
	ducked: boolean;
	mix: AmbientMix;
}

export function createAmbient(start: () => AmbientEngine = startAmbient) {
	const read = () => {
		try {
			return localStorage.getItem(AMBIENT_KEY);
		} catch {
			return null;
		}
	};
	let state: AmbientState = { playing: false, ducked: false, mix: parseMix(read()) };
	let engine: AmbientEngine | null = null;
	let focusing = false;
	const listeners = new Set<() => void>();

	const update = (change: Partial<AmbientState>) => {
		state = { ...state, ...change };
		if (state.playing && isAudible(state.mix)) {
			engine ??= start();
			engine.set(state.mix, state.ducked);
		} else {
			engine?.stop();
			engine = null;
		}
		listeners.forEach((listener) => listener());
	};

	return {
		get: () => state,
		subscribe(listener: () => void) {
			listeners.add(listener);
			return () => void listeners.delete(listener);
		},
		setPlaying: (playing: boolean) => update({ playing }),
		setMix(change: Partial<AmbientMix>) {
			const mix = { ...state.mix, ...change };
			update({ mix, playing: state.playing || (change.withTimer === true && focusing) });
			try {
				localStorage.setItem(AMBIENT_KEY, JSON.stringify(mix));
			} catch {
				/* storage unavailable */
			}
		},
		/** Told by the Island: whether music plays, and whether a focus block is running. */
		follow({ ducked, focusRunning }: { ducked: boolean; focusRunning: boolean }) {
			const turned = focusRunning !== focusing;
			focusing = focusRunning;
			const playing = turned && state.mix.withTimer ? focusRunning : state.playing;
			if (ducked !== state.ducked || playing !== state.playing) update({ ducked, playing });
		}
	};
}

export const ambient = createAmbient();
