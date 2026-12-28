// The field of flowers of the last hour: the whole catalog, by colors, moving with
// the wind. The graphics card places every petal, so there can be thousands.
import { program, surface, type GL } from "./gl";
import { ball, LIGHT, petal, setLight, type Color, type Light } from "./glass";

export interface Plant {
	petals: Color[];
	heart: Color;
	deep: Color;
}

/** How much bigger the flowers of a row are than those of the one behind. */
const NEARER = 1.13;

interface Spot {
	x: number;
	/** Where its stem comes out of the ground. */
	y: number;
	size: number;
}

/**
 * Rows of flowers that fill a field, small far away and big in front. As many as
 * asked: the number of rows is the one whose height is nearest to the field's.
 */
export function sow(count: number, width: number, top: number, height: number): Spot[] {
	let best = { rows: 0, first: 0, off: Infinity };
	for (let rows = 3; rows < 40; rows++) {
		const sizes = Array.from({ length: rows }, (_, i) => NEARER ** i);
		const first = (width / (2 * count)) * sizes.reduce((sum, size) => sum + 1 / size, 0);
		const off = Math.abs(0.9 * first * sizes.reduce((sum, size) => sum + size, 0) - height);
		if (off < best.off) best = { rows, first, off };
	}
	const spots: Spot[] = [];
	let y = top;
	for (let row = 0; row < best.rows; row++) {
		const size = best.first * NEARER ** row;
		y += size * 0.9;
		const inRow = row === best.rows - 1 ? count - spots.length : Math.round(width / (2 * size));
		for (let i = 0; i < inRow && spots.length < count; i++) {
			// Not in line: nobody planted them with a ruler.
			const odd = Math.sin(row * 12.9898 + i * 78.233) * 43758.5453;
			const jitter = odd - Math.floor(odd) - 0.5;
			spots.push({
				x: ((i + 0.5 + (row % 2) * 0.5 - 0.25 + jitter * 0.6) / inRow) * width,
				y: y + jitter * size * 0.5,
				size: size * (1 + jitter * 0.24)
			});
		}
	}
	return spots;
}

const PLACE = `
in vec3 position, normal, tint, deep;
in float along;
in vec4 flower, part;
uniform mat4 uEye;
uniform vec2 uPage;
uniform vec4 uLean;
uniform float uTime, uGrown, uKind, uFar, uLift;
out vec3 vAt, vNormal, vOwn, vTint, vDeep;
out vec4 vCell;
out float vAlong;

vec3 around(vec3 p, vec4 t) { // x and y: the leaning of the head
	p.yz = mat2(t.w, t.z, -t.z, t.w) * p.yz;
	p.xz = mat2(t.y, -t.x, t.x, t.y) * p.xz;
	return p;
}

void main() {
	float size = flower.z, seed = flower.w;
	// They come out from the front to the back, each one with a little jump.
	float age = clamp(uGrown * 2.4 - part.z * 1.4, 0., 1.);
	float up = 1. - exp(-6. * age) * cos(6.5 * age);
	up *= smoothstep(0., .02, age);
	float near = smoothstep(uLean.z, 0., distance(uLean.xy, flower.xy - vec2(0., size * 2.)));
	size *= 1. + near * .5;
	float tall = size * (1.75 + 1.1 * fract(seed * 7.31)) * up;
	float wind = sin(uTime * 1.15 + flower.x * .011 + seed * 5.) * .45 + sin(uTime * .53 + flower.x * .004) * .8;
	vec2 head = vec2(wind * size * .16, -tall);
	float c = cos(wind * .16), s = sin(wind * .16);
	vec4 lean = vec4(s, c, -.34, .94);
	vec3 p, n;
	if (uKind < .5) {
		// A petal: it opens while the stem grows.
		float open = smoothstep(.35, 1., age);
		float fold = (1. - open) * 1.35 - .08 + .03 * sin(uTime * 1.4 + part.x * 3. + seed * 9.);
		vec2 f = vec2(sin(fold), cos(fold));
		p = position * vec3(part.y, 1., 1.) * .9;
		p.yz = vec2(p.y * f.y - p.z * f.x, p.y * f.x + p.z * f.y) + vec2(.1, mod(part.w, 2.) * -.07);
		n = vec3(normal.x, normal.y * f.y - normal.z * f.x, normal.y * f.x + normal.z * f.y);
		vec2 r = vec2(sin(part.x), cos(part.x));
		p.xy = vec2(p.x * r.y + p.y * r.x, p.y * r.y - p.x * r.x);
		n.xy = vec2(n.x * r.y + n.y * r.x, n.y * r.y - n.x * r.x);
		p = around(p, lean) * size * up; n = around(n, lean);
		p.xy += vec2(head.x, -head.y);
	} else if (uKind < 1.5) {
		p = around(position * vec3(.5, .5, .26) + vec3(0., 0., .16), lean) * size * smoothstep(.45, 1., age);
		n = around(normal * vec3(1., 1., 2.), lean);
		p.xy += vec2(head.x, -head.y);
	} else {
		// The stem goes from the ground to the head, bent by the wind.
		float h = position.y;
		p = vec3(position.x * size * .055 + head.x * h * h, tall * h, position.z * size * .055 - .1 * size);
		n = normal;
	}
	// Nearer rows are really in front, and each flower stays where it was planted.
	float z = part.z < 0. ? 0. : (1. - part.z) * uFar * .3;
	float shrink = (uFar - z) / uFar;
	vec3 at = vec3((flower.x - uPage.x * .5 + p.x) * shrink, (uPage.y * .5 - flower.y + uLift + p.y) * shrink, z + p.z);
	vAt = at; vNormal = n; vOwn = position; vAlong = along;
	vTint = tint; vDeep = deep;
	vCell = vec4(part.xy, vec2(part.w));
	gl_Position = uEye * vec4(at, 1.);
}`;

const GREEN: Color = [0.42, 0.78, 0.55];
const SHADE: Color = [0.07, 0.24, 0.2];

export function createGarden(gl: GL, units: { scene: number; symbol: number }) {
	const paint = program(gl, PLACE, LIGHT);
	const shapes = {
		petal: petal(gl, 9, 8),
		heart: ball(gl, 8, 12),
		stem: surface(gl, 7, 5, (r, c) => [Math.sin(c * 2 * Math.PI), r, Math.cos(c * 2 * Math.PI)])
	};
	let plants: Plant[] = [];
	let columns = 1;
	let spots: Spot[] = [];
	let petals = 0;
	let size = "";

	/** Where each one goes on a screen like this. */
	const layOut = (width: number, height: number) => {
		size = `${width} ${height}`;
		const field = sow(plants.length, width * 1.04, height * 0.775, height * 0.27);
		// From left to right, in the order they came: by colors.
		spots = field.map((spot) => ({ ...spot, x: spot.x - width * 0.02 })).sort((a, b) => a.x - b.x);
		const [front, back] = [
			Math.max(...spots.map(({ y }) => y)),
			Math.min(...spots.map(({ y }) => y))
		];
		const ofPetals: number[] = [];
		const ofHearts: number[] = [];
		const ofStems: number[] = [];
		plants.forEach(({ petals: colors, heart, deep }, i) => {
			const spot = spots[i];
			const flower = [spot.x, spot.y, spot.size, (i * 0.618034) % 1];
			const far = (front - spot.y) / (front - back || 1);
			colors.forEach((color, k) => {
				const turn = (k / colors.length) * 2 * Math.PI;
				const broad = Math.min(2.6, Math.max(0.72, 12.6 / colors.length));
				const dark = color.map((v, j) => v * 0.7 + deep[j] * 0.3);
				ofPetals.push(...flower, turn, broad, far, k, ...color, ...dark);
			});
			const cell = [(i % columns) / columns, Math.floor(i / columns) / columns];
			ofHearts.push(...flower, ...cell, far, 1 / columns, ...heart, ...deep);
			ofStems.push(...flower, 0, 0, far, 0, ...GREEN, ...SHADE);
		});
		petals = ofPetals.length / 14;
		shapes.petal.many(new Float32Array(ofPetals), [4, 4, 3, 3]);
		shapes.heart.many(new Float32Array(ofHearts), [4, 4, 3, 3]);
		shapes.stem.many(new Float32Array(ofStems), [4, 4, 3, 3]);
	};

	return {
		/** The flowers, in order, and all their symbols in a square of so many columns. */
		plant(all: Plant[], symbols: HTMLCanvasElement, across: number) {
			plants = all;
			columns = across;
			size = "";
			gl.activeTexture(gl.TEXTURE0 + units.symbol);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, symbols);
			gl.generateMipmap(gl.TEXTURE_2D);
		},
		/** Which flower is at a place of the page, and where its head is. */
		at(x: number, y: number, lift: number) {
			let found: { index: number; x: number; y: number } | undefined;
			let nearest = Infinity;
			spots.forEach((spot, index) => {
				const head = spot.y - lift - spot.size * 2.2;
				const far = Math.hypot(x - spot.x, y - head) / spot.size;
				if (far < 1.25 && far < nearest) {
					nearest = far;
					found = { index, x: spot.x, y: head - spot.size };
				}
			});
			return found;
		},
		/** \`grown\` goes from bare earth (0) to all in flower (1). */
		draw(
			light: Light,
			page: readonly [width: number, height: number],
			grown: number,
			lift: number,
			pointer: readonly [number, number]
		) {
			if (!plants.length || grown <= 0) return;
			if (size !== `${page[0]} ${page[1]}`) layOut(...page);
			setLight(paint, light, units);
			paint.set("uPage", page);
			paint.set("uFar", light.camera[2]);
			paint.set("uGrown", grown);
			paint.set("uLift", lift);
			paint.set("uLean", [pointer[0], pointer[1] + lift, page[1] * 0.075, 0]);
			paint.set("uSolid", 1);
			paint.set("uBehind", 0);
			paint.set("uGlow", 0.2);
			paint.set("uBend", 24 * light.ratio);
			paint.int("uFinish", 0);
			const pass = (kind: number, part: number, milk: number) => {
				paint.set("uKind", kind);
				paint.int("uPart", part);
				paint.set("uMilk", milk);
			};
			pass(2, 0, 0.6);
			shapes.stem.draw(plants.length);
			pass(0, 0, 0.62);
			shapes.petal.draw(petals);
			pass(1, 2, 0.75);
			shapes.heart.draw(plants.length);
		}
	};
}
