// What is made of glass: the letters, blown like tubes, and the flowers, whose
// petals open one by one. The shader bends the picture behind each piece.
import { program, skin, surface, type GL, type Matrix, type Mesh, type Program } from "./gl";

// ── Shapes ──

type Point = readonly [x: number, y: number];

const HALF = Math.PI / 2;
/** Half of what a stroke of a letter is thick. */
const THICK = 40;

/** A line of points that goes through strokes and arcs. */
function path(...steps: (Point | [cx: number, cy: number, r: number, from: number, to: number])[]) {
	const out: Point[] = [];
	for (const step of steps) {
		if (step.length === 2) out.push(step);
		else {
			const [cx, cy, r, from, to] = step;
			for (let i = 0; i <= 14; i++) {
				const a = from + ((to - from) * i) / 14;
				out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
			}
		}
	}
	return out;
}

/** How far a point of the drawing is from a line. */
function awayFrom(line: Point[], x: number, y: number): number {
	let nearest = Infinity;
	for (let i = 1; i < line.length; i++) {
		const a = line[i - 1];
		const dx = line[i][0] - a[0];
		const dy = line[i][1] - a[1];
		const along = ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1);
		const f = Math.min(1, Math.max(0, along));
		nearest = Math.min(nearest, (x - a[0] - dx * f) ** 2 + (y - a[1] - dy * f) ** 2);
	}
	return Math.sqrt(nearest);
}

/** Where two strokes meet the glass runs together, as it does when it is hot. */
const melt = (a: number, b: number, by: number) => {
	const h = Math.max(by - Math.abs(a - b), 0) / by;
	return Math.min(a, b) - (h * h * by) / 4;
};

/** A letter of round tubes. The drawing goes down and the world goes up. */
function letter(gl: GL, drawn: Point[][]): Mesh {
	const strokes = drawn.map((line) => line.map(([x, y]) => [x, -y] as const));
	const all = strokes.flat();
	const [xs, ys] = [all.map(([x]) => x), all.map(([, y]) => y)];
	const room = THICK + 24;
	// Going through the glass, how far it is on the drawing does not change.
	let [x, y] = [Number.NaN, Number.NaN];
	let flat: number[] = [];
	return skin(
		gl,
		[
			[Math.min(...xs) - room, Math.min(...ys) - room, -room],
			[Math.max(...xs) + room, Math.max(...ys) + room, room]
		],
		7,
		(atX, atY, z) => {
			if (atX !== x || atY !== y) {
				[x, y] = [atX, atY];
				flat = strokes.map((line) => awayFrom(line, x, y));
			}
			return flat.map((away) => Math.hypot(away, z) - THICK).reduce((a, b) => melt(a, b, 26));
		}
	);
}

/** The strokes of B, l and m in a drawing of 1100 × 344, y down. */
const LETTERS: Point[][][] = [
	[
		path([60, 281], [60, 40]),
		path([80, 40], [124, 40], [124, 99, 59, -HALF, HALF], [80, 158]),
		path([80, 158], [138, 158], [138, 219.5, 61.5, -HALF, HALF], [80, 281])
	],
	[path([293, 281], [293, 40])],
	[
		path([834, 281], [834, 218], [886, 218, 52, Math.PI, 2 * Math.PI], [938, 281]),
		path([938, 218], [990, 218, 52, Math.PI, 2 * Math.PI], [1042, 281])
	]
];

/** One petal, from the middle of the flower (0) to its tip (1), thick as a drop. */
export const petal = (gl: GL, rows = 30, columns = 22) =>
	surface(gl, rows, columns, (r, c) => {
		const wide =
			r < 0.64
				? Math.sin((r / 0.64) * HALF) ** 0.86
				: Math.sqrt(Math.max(0, 1 - ((r - 0.64) / 0.36) ** 2));
		const angle = c * 2 * Math.PI;
		const half = 0.285 * wide;
		return [
			Math.cos(angle) * half,
			r,
			// It curves up like a spoon, and is thinner than wide.
			Math.sin(angle) * half * 0.42 + 0.16 * r * r - 0.1 * Math.cos(angle * 2) * half * r
		];
	});

export const ball = (gl: GL, rows = 26, columns = 40) =>
	surface(gl, rows, columns, (r, c) => {
		const [a, b] = [r * Math.PI, c * 2 * Math.PI];
		return [Math.sin(a) * Math.cos(b), Math.cos(a), -Math.sin(a) * Math.sin(b)];
	});

// ── Light ──

const VERTEX = `
in vec3 position, normal;
in float along;
uniform mat4 uEye, uPlace;
uniform vec3 uTint, uDeep;
out vec3 vAt, vNormal, vOwn, vTint, vDeep;
out vec4 vCell;
out float vAlong;
void main() {
	vec4 at = uPlace * vec4(position, 1.);
	vAt = at.xyz; vOwn = position; vAlong = along; vTint = uTint; vDeep = uDeep;
	vCell = vec4(0., 0., 1., 1.);
	// Placed with the same scale in every direction or nearly: enough for the light.
	vNormal = mat3(uPlace) * normal;
	gl_Position = uEye * at;
}`;

/** The finishes of the program, each one a material. */
export const FINISH = { color: 0, porcelain: 1, night: 2, silver: 3 } as const;

export const LIGHT = `
in vec3 vAt, vNormal, vOwn, vTint, vDeep;
in vec4 vCell;
in float vAlong;
uniform sampler2D uScene, uSymbol;
uniform vec2 uSize;
uniform vec3 uCamera, uZenith, uHorizon, uGround, uLamp, uLook;
uniform float uMilk, uBend, uSolid, uBehind, uGlow, uTime;
uniform int uFinish, uPart;
out vec4 color;

// What the glass reflects: the sky of the hour, and the two big lamps of a studio.
vec3 room(vec3 d) {
	float h = d.y * .5 + .5;
	return mix(mix(uGround, uHorizon, smoothstep(.18, .5, h)), uZenith, smoothstep(.5, .92, h));
}
float lamps(vec3 d) {
	float top = smoothstep(.58, .66, d.y) * smoothstep(.97, .9, d.y) * smoothstep(-.78, -.62, d.x) * smoothstep(.62, .46, d.x);
	float side = smoothstep(.78, .85, d.x) * smoothstep(-.4, -.22, d.y) * smoothstep(.6, .42, d.y);
	float spark = pow(max(dot(d, normalize(vec3(-.42, .78, .46))), 0.), 90.);
	return top * .8 + side * .45 + spark * 2.4;
}

void main() {
	vec2 uv = gl_FragCoord.xy / uSize;
	vec4 here = texture(uScene, uv);
	float alpha = uSolid * (1. - uBehind * here.a);
	if (alpha < .01) discard;
	vec3 n = normalize(vNormal), v = normalize(uCamera - vAt);
	if (dot(n, v) < 0.) n = -n;
	float facing = clamp(dot(n, v), 0., 1.), edge = 1. - facing;
	vec3 mirror = reflect(-v, n);
	vec3 shine = room(mirror);
	float lit = lamps(mirror);
	float fresnel = .04 + .96 * pow(edge, 4.);
	vec3 tint = mix(vDeep, vTint, clamp(vAlong * 1.15 + .1, 0., 1.));

	if (uPart == 1) {
		// An eye: dark glass, with a pupil that is always on the side it looks to.
		float toward = dot(normalize(vOwn), normalize(vec3(uLook.xy, 1.15)));
		vec3 c = mix(vec3(.05, .04, .16), vDeep * .3, .25) + shine * (fresnel * .7 + .03);
		c = mix(c, vec3(1.) - .1 * smoothstep(1., .92, toward), smoothstep(.918, .928, toward) * uLook.z);
		c += uLamp * lit * (.1 + fresnel);
		color = vec4(c * alpha, alpha);
		return;
	}

	vec4 mark = vec4(0);
	if (uPart == 2) {
		// The middle of a program's flower, with its symbol in front.
		vec2 s = vOwn.xy * vec2(.5, -.5) / .78 + .5;
		if (vOwn.z > 0. && s == clamp(s, 0., 1.)) mark = texture(uSymbol, vCell.xy + s * vCell.zw);
	}

	vec3 c;
	if (uFinish == 1) {
		float light = .62 + .38 * dot(n, normalize(vec3(-.35, .8, .55)));
		c = mix(vec3(.70, .72, .82), vec3(1.), light) * mix(vec3(1), uHorizon, .1);
		c = mix(c, c * mix(vec3(1), tint, .55), pow(edge, 1.5) * .6) + shine * fresnel * .35;
		c += uLamp * lit * (.1 + fresnel * .5);
	} else if (uFinish == 2) {
		c = vec3(.022, .024, .04) + tint * .05 + shine * (fresnel + .05);
		c += tint * pow(edge, 2.6) * .8;
		c += uLamp * lit * (.13 + fresnel * .6);
	} else if (uFinish == 3) {
		float grey = dot(shine, vec3(.3, .55, .15));
		c = mix(vec3(grey), shine, .3) * .8 + .14;
		c *= .55 + .55 * smoothstep(-.5, .8, n.y);
		c += uLamp * lit * .55 + pow(edge, 3.) * .2;
	} else {
		// Glass: what is behind, bent more towards the edges and apart by colors.
		vec2 bend = -n.xy * uBend * (.35 + edge * 1.25) / uSize;
		float soft = 1. + uMilk * 3.;
		vec3 through = vec3(
			textureLod(uScene, uv + bend * .9, soft).r,
			textureLod(uScene, uv + bend, soft).g,
			textureLod(uScene, uv + bend * 1.12, soft).b
		);
		c = through * mix(vec3(1), tint, .35 + .65 * facing) * 1.12;
		// Its own body: the light that stays inside, more where it goes out.
		float inside = .55 + .45 * dot(n, normalize(vec3(-.25, .85, .45)));
		c = mix(c, mix(tint, vec3(1), .12) * (.6 + .5 * inside), uMilk);
		c += tint * pow(max(dot(n, normalize(vec3(.2, -.9, .25))), 0.), 2.4) * .5;
		c = mix(c, shine, fresnel * .7);
		// The rainbow of a thin film, only near the rim.
		vec3 film = .5 + .5 * cos(6.2832 * (vec3(0., .33, .67) + facing * 1.7 + vAlong * .6 + uTime * .02));
		c += film * pow(edge, 2.) * .36;
		c += (tint * .4 + .6) * smoothstep(.5, 1., edge) * .3;
		c += uLamp * lit * (.17 + fresnel * .8);
	}
	c += tint * uGlow * (.35 + .65 * facing);
	c = mix(c, mark.rgb / max(mark.a, .001), mark.a * .97);
	color = vec4(min(c, vec3(1.3)) * alpha, alpha);
}`;

export type Color = readonly [number, number, number];

export const hex = (color: string): Color => {
	const full = /^#(.)(.)(.)$/.test(color) ? color.replace(/[^#]/g, "$&$&") : color;
	return [1, 3, 5].map((i) => Number.parseInt(full.slice(i, i + 2), 16) / 255) as unknown as Color;
};

export interface Look {
	/** Light to deep. */
	tint: Color;
	deep: Color;
	finish?: number;
	/** How cloudy the glass is: 0 clear, 1 opaque. */
	milk?: number;
	/** How far it moves what is behind, in pixels of the page. */
	bend?: number;
	solid?: number;
	/** 1 when the mountain hides it. */
	behind?: number;
	glow?: number;
}

export interface Light {
	eye: Matrix;
	camera: Color;
	size: readonly [number, number];
	ratio: number;
	zenith: Color;
	horizon: Color;
	ground: Color;
	lamp: Color;
	time: number;
}

/** Gives a program the light of the moment. */
export function setLight(paint: Program, light: Light, units: { scene: number; symbol: number }) {
	paint.use();
	paint.int("uScene", units.scene);
	paint.int("uSymbol", units.symbol);
	paint.set("uEye", light.eye);
	paint.set("uCamera", light.camera);
	paint.set("uSize", light.size);
	paint.set("uZenith", light.zenith);
	paint.set("uHorizon", light.horizon);
	paint.set("uGround", light.ground);
	paint.set("uLamp", light.lamp);
	paint.set("uTime", light.time);
}

export function createGlass(gl: GL, units: { scene: number; symbol: number }) {
	const paint = program(gl, VERTEX, LIGHT);
	const letters = LETTERS.map((strokes) => letter(gl, strokes));
	const shapes = { petal: petal(gl), ball: ball(gl) };
	let ratio = 1;

	const piece = (mesh: Mesh, place: Matrix, look: Look, part = 0, eye: Color = [0, 0, 1]) => {
		paint.set("uPlace", place);
		paint.set("uTint", look.tint);
		paint.set("uDeep", look.deep);
		paint.set("uMilk", look.milk ?? 0.2);
		paint.set("uBend", (look.bend ?? 40) * ratio);
		paint.set("uSolid", look.solid ?? 1);
		paint.set("uBehind", look.behind ?? 0);
		paint.set("uGlow", look.glow ?? 0);
		paint.set("uLook", eye);
		paint.int("uFinish", look.finish ?? 0);
		paint.int("uPart", part);
		mesh.draw();
	};

	return {
		begin(light: Light) {
			ratio = light.ratio;
			setLight(paint, light, units);
			gl.enable(gl.DEPTH_TEST);
			gl.enable(gl.CULL_FACE);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		},
		end() {
			gl.disable(gl.DEPTH_TEST);
			gl.disable(gl.CULL_FACE);
			gl.disable(gl.BLEND);
		},
		letter: (index: number, place: Matrix, look: Look) => piece(letters[index], place, look),
		petal: (place: Matrix, look: Look) => piece(shapes.petal, place, look),
		ball: (place: Matrix, look: Look) => piece(shapes.ball, place, look),
		eye: (place: Matrix, look: Look, to: Color) => piece(shapes.ball, place, look, 1, to),
		heart: (place: Matrix, look: Look) => piece(shapes.ball, place, look, 2)
	};
}
