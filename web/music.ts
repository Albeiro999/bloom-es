// "Amanece en flor": a song made for this page and synthesised on the spot, without any
// audio file. One clock moves it all: what sounds, the verses and the visualizer.
import { PETALS } from "../src/components/BloomFlower";
import { text } from "./text";

// ── The score ──

/** Seconds of a sixteenth, at 92 beats a minute: the whole score counts in them. */
const STEP = 60 / 92 / 4;

/**
 * The verses, and the flute that sings them with one note for each syllable: the
 * sixteenth where it starts, how loud from 1 to 9, the words, and the notes as "name
 * length". What comes before a ~ is a grace note, and a dash is a rest.
 */
const VERSES: [start: number, force: number, words: string, notes: string][] = [
	[62, 7, "Se pone rosa el nevado", "A4 2 C5 3 D5 1 G5~E5 8 G5 1 E5 3 D5 6 C5 5"],
	[94, 7, "Y ya va aflojando el frío", "C5 2 D5 3 C5 1 A4 4 G4 6 A4 2 C5 1 A4 9"],
	[126, 8, "La noche junta sus cosas", "A4 2 E5 3 G5 1 C6~A5 8 G5 1 E5 3 E5 5 D5 4"],
	[156, 7, "Y se va sin hacer ruido", "C5 2 D5 2 E5 6 D5 2 A4 4 G4 4 C5 1 A4 11"],
	[192, 8, "Hay una flor en el patio", "C5 2 D5 1 E5 1 A5~G5 8 A5 2 G5 2 E5 5 D5 4"],
	[220, 8, "Que se va abriendo de a poco", "C5 2 E5 2 G5 4 A5 6 G5 2 D5 4 E5 6 C5 5"],
	[254, 9, "Primero un pétalo, y otro", "A4 2 C5 3 D5 1 E5 3 G5 1 A5 6 - 2 A5~C6 6 A5 5"],
	[286, 9, "Y ya está entera de sol", "C5 1 D5 1 E5 1 G5 7 E5 4 D5 4 A5~G5 14"],
	// A breath, without words.
	[322, 0, "", ""],
	[352, 7, "Sube el olor del café", "A4 2 C5 1 D5 1 G5~E5 8 G5 1 E5 3 D5 10"],
	[382, 6, "Y el día empieza por vos", "G5 2 A5 3 G5 1 E5 4 D5 4 E5 4 C5 12"]
];

/** The other petal: a second flute that joins at "y otro". */
const SECOND_FLUTE: [start: number, force: number, notes: string][] = [
	[272, 5, "A5 6 F5 5"],
	[289, 5, "D5 7 B4 8 E5 14"]
];

/** The four strings under the hand in each chord, from the lowest. */
const CHORDS: Record<string, string> = {
	Am: "A3 E4 A4 C5",
	C: "G3 E4 G4 C5",
	G: "G3 D4 G4 B4",
	F: "F3 C4 F4 A4",
	Em: "E3 B3 E4 G4",
	"G/B": "B3 D4 G4 B4",
	"F/A": "A3 C4 F4 A4"
};

/**
 * Bar by bar: the chords, how loud the charango and the pad are, and what everybody
 * plays on each sixteenth. In the charango a number is a string of the chord, and a
 * letter a note of its melody, from the a of 440 up. In the strumming, the bombo and the
 * shaker it is how hard they are hit, and a dash is the hand that silences the strings.
 */
const BARS = `
	Am         9  0  0.1.2.c.e..dc.a.  -                    5...............
	F          9  0  0.1.2.a.c..dc.a.
	C          9  0  0.1.2.c.e..ge.d.
	G          9  0  0.1.2.b.d...2.1.

	Am         5  0  0.1.2.3.2.1.2.1.  A2 8 E3 6 B2 2
	C          5  0  0.1.2.3.2.1.2.1.  C3 8 G2 8
	G          5  0  0.1.2.1.0.1.2.1.  G2 8 D3 6 G2 2
	Am         5  0  0.1.2.1.e..dc.1.  A2 14 G2 2
	F          5  5  0.112.3.2.112.1.  F2 8 C3 6 F2 2       -                 4...............
	G          5  5  0.112.3.2.112.1.  G2 8 D3 4 B2 4       -                 4...............
	C Em       5  5  0.112.1.0.112.1.  C3 8 B2 8            -                 4.......3.......
	Am         5  6  0.1.2.1.0.a.c.e.  A2 12 A2 2 B2 2      -                 4.......3.....2.

	C          5  8  0.112.3.2.112.3.  C3 6 C3 2 G2 6 C3 2  ....5-3-....5-3-  7.....3.5.....3.  ..4.2.4...4.2.45
	G/B        5  8  0.112.3.2.112.3.  B2 6 B2 2 G2 6 G2 2  ....5-3-....5-3-  7.....3.5.....3.  ..4.2.4...4.2.45
	F/A        5  8  0.112.3.2.112.3.  A2 6 A2 2 F2 6 F2 2  ....5-3-....5-3-  7.....3.5.....3.  ..4.2.4...4.2.45
	C          5  8  0.112.3.2.112.3.  G2 6 G2 2 C3 4 B2 4  ....5-3-....5-34  7.....3.5...3.3.  ..4.2.4...4.2.45
	Am         5  8  0.112.3.2.112.3.  A2 6 A2 2 E3 6 G2 2  ....5-3-....5-3-  7.....3.5.....3.  ..4.2.4...4.2.45
	F          5  8  0.112.3.2.112.3.  F2 6 F2 2 C3 6 F2 2  ....5-3-....5-3-  7.....3.5.....3.  ..4.2.4...4.2.45
	G          5  8  0.112.3.2.112.3.  G2 6 G2 2 D3 4 B2 4  ....5-3-....5-34  7.....3.5...3.3.  ..4.2.4...4.2.45
	C          5  8  0.1.2.3.2.1.2.1.  C3 6 C3 2 G2 4 E2 4  5...............  7.....3.4.......  ..4.2.3.........

	F          8  9  0.1.2.a.e.......  F2 15                -                 3...............
	G          8  9  0.1.2.b.d.......  G2 12

	Am         5  7  0.1.2.3.2.1.2.1.  A2 8 E3 6 A2 2       -                 4...............
	G          5  7  0.1.2.3.d..2..1.  G2 8 D3 6 G2 2       -                 4...............
	F G        5  7  0.1.2.1.0.1.2.1.  F2 8 G2 8            -                 4.......3.......
	C C C G/B  5  4  0.1.2.c.2.1.0.d.  C3 12 B2 4           4...............  3...............
`
	.split("\n")
	.map((row) => row.trim().split(/ {2,}/))
	.filter(([chords]) => chords);

/** Seconds it lasts, before it starts again. */
const LENGTH = BARS.length * 16 * STEP;

type Part = "flute" | "charango" | "strum" | "bass" | "pad" | "bombo" | "shaker";

interface Note {
	part: Part;
	/** Seconds. */
	at: number;
	lasts: number;
	hz: number;
	/** From 0 to 1. */
	force: number;
	/** The note it is tied to, and the grace note that it comes through. */
	tied?: number;
	grace?: number;
}

/** Chance that is always the same: everybody hears what was measured. */
function dice(seed: number) {
	return () => {
		seed = (seed * 16807) % 2147483647;
		return seed / 2147483647;
	};
}

/** The key of a note like "A4", on a piano where 69 is the a of 440. */
const keyOf = (name: string) => "C D EF G A B".indexOf(name[0]) + 12 * Number(name[1]) + 12;
const hertz = (key: number) => 440 * 2 ** ((key - 69) / 12);

const NOTES = compose();

function compose(): Note[] {
	const notes: Note[] = [];
	const chance = dice(92);
	const add = (part: Part, at: number, lasts: number, key: number, force: number, from = {}) =>
		notes.push({ part, at, lasts, hz: hertz(key), force: force / 9, ...from });
	/** Nobody plays like a clock: some milliseconds and some force away. */
	const near = (step: number) => Math.max(0, step * STEP + (chance() - 0.5) * 0.012);
	const hand = (force: number) => force * (0.9 + chance() * 0.2);

	/** Notes one after another, that lean on the beat. */
	const sing = (part: Part, start: number, force: number, line: string) => {
		let step = start;
		let tied: number | undefined;
		for (const [, grace, name, length] of line.matchAll(/(?:(\w+)~)?(\S+) (\d+)/g)) {
			const key = keyOf(name);
			if (name !== "-")
				add(part, step * STEP, Number(length) * STEP, key, step % 4 ? force * 0.9 : force, {
					tied,
					grace: grace && hertz(keyOf(grace))
				});
			tied = name === "-" ? undefined : hertz(key);
			step += Number(length);
		}
	};
	for (const [start, force, , line] of VERSES) sing("flute", start, force, line);
	for (const [start, force, line] of SECOND_FLUTE) sing("flute", start, force, line);

	for (const [bar, row] of BARS.entries()) {
		const [chords, loud, soft, picking, bass = "", strum = "", bombo = "", shaker = ""] = row;
		const names = chords.split(" ");
		const span = 16 / names.length;
		sing("bass", bar * 16, 9, bass);
		for (let step = 0; step < 16; step++) {
			const at = near(bar * 16 + step);
			const name = names[Math.floor(step / span)];
			const until = (bar * 16 + (names.lastIndexOf(name) + 1) * span) * STEP;
			const strings = CHORDS[name].split(" ").map(keyOf);
			/** The notes of the chord, as close together as they get from that one up. */
			const above = (low: number) =>
				[...new Set(strings.map((key) => low + ((key - low + 60) % 12)))].sort((a, b) => a - b);

			if (Number(soft) && step === names.indexOf(name) * span) {
				const start = (bar * 16 + step) * STEP;
				for (const key of above(59)) add("pad", start, until - start, key, Number(soft));
			}
			const pick = picking[step] ?? ".";
			if (pick !== ".") {
				const melody = /[a-g]/.test(pick);
				const key = melody
					? keyOf(pick.toUpperCase() + (pick < "c" ? 4 : 5))
					: strings[Number(pick)];
				const force = Number(loud) * (melody ? 1 : 0.72) * (step % 4 ? 0.85 : 1);
				add("charango", at, Math.max(until - at, STEP * 2), key, hand(force));
			}
			if (Number(strum[step])) {
				const rest = strum.slice(step + 1).search(/[^.]/);
				const lasts = rest < 0 ? until - at : (rest + 1) * STEP;
				const keys = above(67);
				// Down on the beat, and up after it.
				if (step % 4) keys.reverse();
				for (const [i, key] of keys.entries())
					add("strum", at + i * 0.014, lasts, key, hand(Number(strum[step])));
			}
			if (Number(bombo[step])) add("bombo", at, 0.8, 37, hand(Number(bombo[step])));
			if (Number(shaker[step])) add("shaker", at, 0.15, 114, hand(Number(shaker[step])));
		}
	}
	return notes.sort((a, b) => a.at - b.at);
}

// ── The instruments ──

const RATE = 48000;

/** Seconds of notes that are always ready: a hidden page only wakes up once a second. */
const AHEAD = 1.5;

/** The mixing desk: how loud, on which side, how much of it goes to the room, and a filter. */
const DESK: Record<
	Part,
	[level: number, side: number, room: number, type: BiquadFilterType, hz: number]
> = {
	flute: [0.24, 0.06, 0.55, "lowpass", 7000],
	charango: [0.145, -0.2, 0.32, "lowpass", 8000],
	strum: [0.05, 0.35, 0.4, "highpass", 300],
	bass: [0.23, 0, 0, "lowpass", 500],
	pad: [0.036, 0, 0.6, "lowpass", 1100],
	bombo: [0.36, 0, 0.12, "lowpass", 700],
	shaker: [0.45, 0.3, 0.25, "bandpass", 6500]
};

/** How a note comes in, how much of it stays, and how it leaves: the times, in seconds. */
const TOUCH: Record<Part, [rise: number, stays: number, leaves: number]> = {
	flute: [0.075, 0.78, 0.032],
	charango: [0.0005, 1, 0.07],
	strum: [0.0005, 1, 0.07],
	bass: [0.018, 0.55, 0.035],
	pad: [0.7, 1, 0.3],
	bombo: [0.0005, 1, 0.07],
	shaker: [0.0005, 1, 0.07]
};

const strings = new Map<number, AudioBuffer>();

/**
 * A plucked string, by Karplus and Strong: a wave that goes round a loop, one period
 * long, and wears out. The charango has them in pairs, never quite alike: one to each
 * side, they shimmer.
 */
function pluck(hz: number): AudioBuffer {
	const known = strings.get(hz);
	if (known) return known;
	const sound = new AudioBuffer({ length: RATE * 2.4, numberOfChannels: 2, sampleRate: RATE });
	strings.set(hz, sound);
	const sides = [sound.getChannelData(0), sound.getChannelData(1)];
	for (const pair of [0, 1]) {
		const period = RATE / (hz * 2 ** ((pair * 3.5 - 1.75) / 1200));
		// Each turn a sample mixes with the one before it, less in the high strings, that
		// turn more often. That takes `wear` samples, and an allpass what is left of the
		// period: with whole samples only, the high strings would be out of tune.
		const wear = (1 - Math.sqrt(1 - 4 * Math.min(0.25, 80 / hz))) / 2;
		const size = Math.floor(period - wear - 0.4);
		const rest = period - wear - size;
		const pull = (1 - rest) / (1 + rest);
		const keep = 10 ** (-3 / (hz * 2.6 * (220 / hz) ** 0.5));

		// The first turn, harmonic by harmonic: where the nail plucks and how soft it is.
		// Each one has its own phase, since all at once they make a click.
		const loop = new Float32Array(size);
		let power = 0;
		for (let n = 1; n * hz < 12000; n++) {
			const level = Math.sin(n * Math.PI * 0.18) / n / (1 + ((n * hz) / (1500 + 6 * hz)) ** 2);
			power += level ** 2 / 2;
			for (let i = 0; i < size; i++)
				loop[i] += level * Math.sin((2 * Math.PI * n * i) / size + 1.26 * n ** 2);
		}

		let [before, input, output, turn] = [0, 0, 0, 0];
		// The nail reaches the second one a little later: whole periods, to add up.
		const start = pair * Math.round((Math.round(0.006 * hz) / hz) * RATE);
		for (let i = start; i < sides[0].length; i++) {
			const now = loop[turn];
			const heard = (now / Math.sqrt(power)) * Math.min(1, (i - start) / (RATE * 0.0012));
			sides[pair][i] += heard;
			sides[1 - pair][i] += heard * 0.35;
			const worn = now + (before - now) * wear;
			before = now;
			output = pull * (worn - output) + input;
			input = worn;
			loop[turn] = output * keep;
			if (++turn === size) turn = 0;
		}
	}
	// The knock of the wooden box.
	for (const side of sides)
		for (let i = 0; i < RATE * 0.12; i++) {
			const t = i / RATE;
			side[i] +=
				0.3 * Math.sin(2 * Math.PI * 405 * t) * Math.min(1, t / 0.001) * Math.exp(-t / 0.018);
		}
	return sound;
}

/** What is worked out once: the sounds that are not strings, and the room. */
function prepare(ctx: BaseAudioContext, out: AudioNode) {
	const chance = dice(7);
	const noise = () => chance() * 2 - 1;
	const record = (seconds: number, wave: (t: number) => number, channels = 1) => {
		const sound = new AudioBuffer({
			length: seconds * RATE,
			numberOfChannels: channels,
			sampleRate: RATE
		});
		for (let channel = 0; channel < channels; channel++) {
			const data = sound.getChannelData(channel);
			for (let i = 0; i < data.length; i++) data[i] = wave(i / RATE);
		}
		return sound;
	};
	const timbre = (...harmonics: number[]) =>
		new PeriodicWave(ctx, { real: [0, ...harmonics.map(() => 0)], imag: [0, ...harmonics] });

	const air = record(2, noise);
	const seeds = record(0.15, (t) => noise() * Math.min(1, t / 0.012) * Math.exp(-t / 0.035));
	const skin = record(
		0.8,
		(t) =>
			(Math.sin(2 * Math.PI * (64 * t + 1.3 * (1 - Math.exp(-t / 0.03)))) * Math.exp(-t / 0.16) +
				0.3 * noise() * Math.exp(-t / 0.012)) *
			Math.min(1, t / 0.003)
	);
	// A room made of noise that fades, darker and darker.
	let dark = 0;
	const echo = record(
		2.4,
		(t) => {
			if (t < 0.018) return (dark = 0);
			dark += (0.06 + 0.5 * Math.exp(-t / 0.35)) * (noise() - dark);
			return dark * Math.exp((-6.9 * t) / 2.2);
		},
		2
	);
	const room = new BiquadFilterNode(ctx, { type: "highpass", frequency: 220 });
	room.connect(new ConvolverNode(ctx, { buffer: echo })).connect(out);
	return {
		ctx,
		out,
		room,
		air,
		seeds,
		skin,
		cane: timbre(1, 0.3, 0.16, 0.06, 0.03, 0.015),
		round: timbre(1, 0.4, 0.15, 0.05),
		wool: timbre(1, 0.4, 0.2, 0.1, 0.05)
	};
}

/** Plays the song, that started, or would have, at that time of the context. */
function perform(studio: ReturnType<typeof prepare>, zero = 0) {
	const { ctx, out, room, air, seeds, skin, cane, round, wool } = studio;
	const dry = new GainNode(ctx);
	const wet = new GainNode(ctx);
	dry.connect(out);
	wet.connect(room);
	const desk = {} as Record<Part, AudioNode>;
	for (const [part, [level, pan, sent, type, frequency]] of Object.entries(DESK)) {
		const side = new StereoPannerNode(ctx, { pan });
		desk[part as Part] = new GainNode(ctx, { gain: level });
		desk[part as Part].connect(new BiquadFilterNode(ctx, { type, frequency })).connect(side);
		side.connect(dry);
		side.connect(new GainNode(ctx, { gain: sent })).connect(wet);
	}
	const sounding = new Set<AudioScheduledSourceNode>();

	/** Plays a note that starts at that time of the context, or that started then. */
	const play = ({ part, lasts, hz, force, tied, grace }: Note, at: number) => {
		const from = Math.max(at, ctx.currentTime);
		const late = from - at;
		const end = at + lasts;
		const [rise, stays, leaves] = TOUCH[part];
		const top = from + (late ? 0.03 : tied && part === "flute" ? rise / 2 : rise);
		const envelope = new GainNode(ctx, { gain: 0 });
		const { gain } = envelope;
		gain.setValueAtTime(0, from);
		gain.linearRampToValueAtTime(force, top);
		if (stays < 1) gain.setTargetAtTime(force * stays, top, 0.2);
		gain.setTargetAtTime(0, Math.max(end - leaves, top), leaves);
		envelope.connect(desk[part]);
		const start = (source: AudioScheduledSourceNode, ...way: AudioNode[]) => {
			[...way, envelope].reduce((node: AudioNode, next) => node.connect(next), source);
			sounding.add(source);
			source.onended = () => sounding.delete(source);
			if (source instanceof AudioBufferSourceNode) source.start(from, late);
			else source.start(from);
			source.stop(end + leaves * 7);
		};

		if (part === "flute") {
			const tone = new OscillatorNode(ctx, { periodicWave: cane, frequency: hz });
			const slide = grace ?? tied;
			if (slide && !late) {
				const [stay, arrive] = grace ? [0.06, 0.08] : [0.002, 0.035];
				tone.frequency.setValueAtTime(slide, from);
				tone.frequency.setValueAtTime(slide, from + stay);
				tone.frequency.exponentialRampToValueAtTime(hz, from + arrive);
			}
			// A long note swells, and trembles once it has settled.
			const calm = Math.max(top, at + 0.3);
			if (lasts > 0.6) gain.setTargetAtTime(force * 0.95, calm, 0.5);
			const tremor = new OscillatorNode(ctx, { frequency: 5.1 });
			const sway = [new GainNode(ctx, { gain: 0 }), new GainNode(ctx, { gain: 0 })];
			for (const [i, depth] of [13, force * 0.07].entries()) {
				sway[i].gain.setValueAtTime(0, calm);
				sway[i].gain.linearRampToValueAtTime(depth, calm + 0.45);
			}
			tremor.connect(sway[0]).connect(tone.detune);
			tremor.connect(sway[1]).connect(gain);
			tremor.start(from);
			tremor.stop(end + 0.25);
			const lips = new GainNode(ctx, { gain: 0.45 });
			lips.gain.setTargetAtTime(0.15, from + 0.03, 0.05);
			start(tone);
			start(
				new AudioBufferSourceNode(ctx, { buffer: air, loop: true }),
				new BiquadFilterNode(ctx, { type: "bandpass", frequency: hz * 2, Q: 0.8 }),
				lips
			);
		} else if (part === "pad")
			for (const side of [-1, 1])
				start(
					new OscillatorNode(ctx, { periodicWave: wool, frequency: hz, detune: side * 5 }),
					new StereoPannerNode(ctx, { pan: side * 0.75 })
				);
		else if (part === "bass")
			start(new OscillatorNode(ctx, { periodicWave: round, frequency: hz }));
		else if (part === "charango")
			start(
				new AudioBufferSourceNode(ctx, { buffer: pluck(hz) }),
				// Played softly, a string is darker too.
				new BiquadFilterNode(ctx, { type: "lowpass", frequency: 1200 + 7500 * force ** 2 })
			);
		else {
			const buffer = part === "strum" ? pluck(hz) : part === "bombo" ? skin : seeds;
			start(new AudioBufferSourceNode(ctx, { buffer }));
		}
	};

	let next = Math.max(0, Math.floor((ctx.currentTime - zero) / LENGTH)) * NOTES.length;
	return {
		/** Seconds of the song that it has played. */
		position: () => ctx.currentTime - zero,
		/** Holds back what is still to come. */
		wait(seconds: number) {
			zero += seconds;
		},
		/** Hands over the notes of the next moments, except for those that are already gone. */
		cue() {
			for (; ; next++) {
				const note = NOTES[next % NOTES.length];
				const at = zero + Math.floor(next / NOTES.length) * LENGTH + note.at;
				if (at > ctx.currentTime + AHEAD) return;
				if (at + note.lasts > ctx.currentTime) play(note, at);
			}
		},
		/** Silences what sounds and what was about to: only the room keeps ringing. */
		stop() {
			const now = ctx.currentTime;
			for (const bus of [dry, wet]) bus.gain.setTargetAtTime(0, now, 0.015);
			for (const source of sounding) source.stop(now + 0.12);
		}
	};
}

/** The whole song at once: to measure it, since nobody hears it. */
export function render(seconds = LENGTH): Promise<AudioBuffer> {
	const ctx = new OfflineAudioContext(2, seconds * RATE, RATE);
	const take = perform(prepare(ctx, ctx.destination));
	take.cue();
	for (let time = 1; time < seconds; time++)
		void ctx.suspend(time).then(() => {
			take.cue();
			return ctx.resume();
		});
	return ctx.startRendering();
}

// ── What the Island shows ──

const stamp = (step: number) => {
	const seconds = step * STEP;
	return `[0${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(2).padStart(5, "0")}]`;
};

/** Bloom's flower comes up like the sun, over a mountain with its snow already pink. */
const COVER = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300" width="300" height="300">
<linearGradient id="sky" x2="0" y2="1"><stop stop-color="#17133f"/><stop offset=".4" stop-color="#4a2470"/><stop offset=".68" stop-color="#c4527f"/><stop offset=".88" stop-color="#ffa877"/></linearGradient>
<linearGradient id="rock" x2="0" y2="1"><stop stop-color="#4b357a"/><stop offset="1" stop-color="#150f33"/></linearGradient>
<radialGradient id="sun"><stop offset=".3" stop-color="#ffe9c9"/><stop offset=".34" stop-color="#ffd9b0" stop-opacity=".75"/><stop offset="1" stop-color="#ffb27c" stop-opacity="0"/></radialGradient>
<rect width="300" height="300" fill="url(#sky)"/>
<g transform="translate(150 140) scale(1.28)">${PETALS.map((color, i) => `<path fill="${color}" transform="rotate(${i * 30})" d="M0 0C-36-30-29-98 0-98S36-30 0 0z"/>`).join("")}<circle r="78" fill="url(#sun)"/></g>
<path fill="url(#rock)" d="M0 286L34 266 66 240 84 247 122 208 137 218 158 188 180 218 194 210 226 244 243 237 272 264 300 278V300H0z"/>
<path fill="#ffc9c4" d="M112 218L122 208 137 218 158 188 180 218 194 210 208 225 195 229 185 223 172 237 160 220 148 233 137 224 124 233z"/>
<path fill="#2b1460" opacity=".42" d="M158 188L180 218 194 210 226 244 243 237 272 264 300 278V300H176L188 266 170 244 178 226z"/>
</svg>`;

let sung = 0;

export const SONG = {
	title: text.songTitle,
	artist: "Bloom Plus",
	durationMs: Math.round(LENGTH * 1000),
	lyrics: VERSES.map(([start, , words]) => {
		// The breath has no words in any language.
		return stamp(start) + (words && text.lyrics[sung++]);
	}).join("\n"),
	cover: `data:image/svg+xml,${encodeURIComponent(COVER)}`
};

// ── The clock ──

/** When the song would have started, in the clock of the page, or null in a pause. */
let startedAt: number | null = null;
let heldAt = 0;
let loops = 0;
let aloud = false;
/** The volume the pretend computer starts with, see pc/host.ts. */
let volume = 0.6 ** 2;

let live: { ctx: AudioContext; master: GainNode; studio: ReturnType<typeof prepare> } | undefined;
let take: ReturnType<typeof perform> | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let sleep: ReturnType<typeof setTimeout> | undefined;

/** Seconds since its first time around. */
const elapsed = () => (startedAt === null ? heldAt : performance.now() - startedAt) / 1000;

function open() {
	// A song: without this an iPhone in silent mode plays it without sound.
	const { audioSession } = navigator as { audioSession?: { type: string } };
	if (audioSession) audioSession.type = "playback";
	const ctx = new AudioContext({ sampleRate: RATE, latencyHint: "playback" });
	const master = new GainNode(ctx, { gain: volume });
	master.connect(ctx.destination);
	// The sound comes a moment after it is asked for, and the system can take it away
	// and give it back: it always goes where the clock is.
	ctx.onstatechange = () => {
		if (startedAt === null || !aloud) return;
		follow();
		player.onChange();
	};
	return { ctx, master, studio: prepare(ctx, master) };
}

/** Takes the sound to where the clock is. */
function follow() {
	take?.stop();
	take = undefined;
	clearTimeout(sleep);
	if (!live) return;
	const { ctx, studio } = live;
	if (startedAt === null || !aloud) sleep = setTimeout(() => void ctx.suspend(), 4000);
	else if (ctx.state === "running") {
		// From the very start nothing is lost, whatever the browser took to wake up.
		take = perform(studio, ctx.currentTime - (elapsed() < 0.2 ? 0 : elapsed()));
		take.cue();
	}
}

function tick() {
	clearTimeout(timer);
	if (startedAt === null) return;
	if (take && live) {
		// How far it is from coming out of the speakers when the clock says. It makes up
		// for it little by little, or starts over from there after the computer slept.
		const { outputLatency = 0 } = live.ctx;
		const ahead = take.position() - Math.min(outputLatency, 0.3) - elapsed();
		if (Math.abs(ahead) > 0.5) follow();
		else {
			if (Math.abs(ahead) > 0.03) take.wait(ahead / 10);
			take.cue();
		}
	}
	if (loops !== Math.floor(elapsed() / LENGTH)) {
		loops = Math.floor(elapsed() / LENGTH);
		player.onChange();
	}
	timer = setTimeout(tick, Math.min(250, ((loops + 1) * LENGTH - elapsed()) * 1000 + 1));
}

/** How much each one moves the visualizer, and the seconds it takes to fade from it. */
const SEEN: Record<Part, [weight: number, fade: number]> = {
	flute: [0.75, Infinity],
	charango: [0.85, 0.24],
	strum: [0.4, 0.12],
	bass: [0.8, 0.5],
	pad: [0.05, Infinity],
	bombo: [0.9, 0.14],
	shaker: [0.6, 0.05]
};

export const player = {
	/** After a play, a pause or a seek, when the song starts again, and when the sound comes or goes. */
	onChange: () => {},
	get playing(): boolean {
		return startedAt !== null;
	},
	/** Whether it is sounding, however low the volume is. */
	get audible(): boolean {
		return take !== undefined;
	},
	/** Milliseconds into the song. */
	position: (): number => (elapsed() % LENGTH) * 1000,
	/** With sound it has to come from a press: browsers ask for it. */
	play(sound: boolean) {
		aloud = sound;
		if (sound) {
			live ??= open();
			void live.ctx.resume();
		}
		startedAt ??= performance.now() - heldAt;
		follow();
		tick();
		player.onChange();
	},
	pause() {
		heldAt = player.position();
		startedAt = null;
		loops = 0;
		follow();
		player.onChange();
	},
	seek(ms: number) {
		heldAt = Math.max(0, ms) % (LENGTH * 1000);
		if (startedAt !== null) startedAt = performance.now() - heldAt;
		loops = 0;
		follow();
		tick();
		player.onChange();
	},
	setVolume(level: number, muted: boolean) {
		volume = muted ? 0 : level ** 2;
		live?.master.gain.setTargetAtTime(volume, live.ctx.currentTime, 0.04);
	},
	/** The eight bands of the visualizer now, an octave each from 62 Hz: read in the score. */
	levels(): number[] {
		const bands = Array.from({ length: 8 }, () => 0);
		for (const { part, at, lasts, hz, force } of player.playing ? NOTES : []) {
			const since = (elapsed() % LENGTH) - at;
			if (since < 0 || since > lasts) continue;
			const [weight, fade] = SEEN[part];
			const below = Math.floor(Math.log2(hz / 62)) - 1;
			// A little of the octave below, its own, and its harmonics: they fade sooner, and
			// flutter more with the breath.
			for (const [i, share] of [0.2, 1, 0.6, 0.36, 0.2, 0.1].entries()) {
				const breath = fade < Infinity ? 0 : 0.08 * i * (1 + Math.sin(2 * Math.PI * 5.1 * since));
				if (below + i in bands)
					bands[below + i] +=
						force * weight * share * (1 - breath) * Math.exp((-since * Math.max(1, i)) / fade);
			}
		}
		return bands.map((level) => 1 - Math.exp(-1.4 * level));
	}
};
