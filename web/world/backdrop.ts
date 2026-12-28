// The Illimani and its lake, at any hour. One shader paints the sky and cuts the
// mountains out of two masks; the colors go from one hour to the next.
import shapes from "../landscape.svg?raw";
import { program, texture, type GL } from "./gl";

/** From top to bottom: 7 of the sky, 2 of the far range, 3 of the rock, 3 of the snow,
 * the shade, the haze, 2 of the hills and 2 of the shore. */
const HOURS = {
	dawn: "0f1140 27296f 5d3484 b8527f f98a75 ffbf92 ffe3b8 a3608f e58c84 6a5694 4f3f7b 2a214f fff1e6 ffc9c4 b592c6 2b1f63 ff9f86 33265f 1c1540 1b1539 0d0a20",
	morning:
		"3f78cf 6f9fe4 a3c3f0 d3dcf0 f6dcd2 ffd0ae ffe0b8 b3b6d6 efcdc6 8a8cc0 6f74a8 8b8ca6 fffaf2 ffe8da d8cfe8 454a8a ffd9c2 6a9584 41706b 34635f 20443f",
	day: "2f8ce6 58a8f0 86c5f7 b0daf9 d3eafb eaf5fb f8f6e8 a9c6dd d3e3ea 8296bf 6d83ab 7f9a9d ffffff eef5fc c9dbf0 3b548c eaf5f8 5f9d7e 3d7a67 2f6f5d 1d4c44",
	afternoon:
		"3a78c8 6c9fd8 a9c4de ead2ca ffc9a0 ffc080 ffdd9c c0afb8 f2cc9c 9c86a6 7f6b94 9a8580 fff8ea ffecd0 e8d2cb 56427a ffd79c 86965a 5a7650 48663f 2a4534",
	dusk: "191450 46206c 8e2f77 d8486b ff7a54 ffb35c ffdc8f a4446f e87a5c 67406f 4b2c5f 291843 ffe3c4 ff9f8a a0588f 2d1450 ff8f5c 321a4d 1b1034 1a0f30 0c0719",
	night:
		"03051a 070b2c 0e1546 1a2666 2b3b82 40529a 5566a8 1f2b61 33437f 37457f 222e60 0f1638 e6edff a9b8e8 5768a8 0a1033 2b3a7e 101843 0a0f2c 090d26 040614"
};

type Hour = keyof typeof HOURS;

/** When each hour is all there is, in minutes of the story; between two it changes. */
const SKIES: [hour: Hour, from: number, to: number][] = [
	["dawn", 0, 402],
	["morning", 436, 452],
	["day", 552, 720],
	["afternoon", 960, 1010],
	["dusk", 1108, 1160],
	["night", 1300, 1540],
	["dawn", 1810, 9999]
];

// The colors mix in OKLab, where halfway between a blue and an orange is not grey.
type Lab = [number, number, number];

function toLab(hex: string): Lab {
	const [r, g, b] = [0, 2, 4].map((i) => {
		const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
		return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
	});
	const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
	return [
		0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
		1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
		0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
	];
}

export function toRgb([L, a, b]: Lab): Lab {
	const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
	return [
		4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
		-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
		-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
	].map((v) => {
		const c = Math.min(1, Math.max(0, v));
		return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
	}) as Lab;
}

const PALETTES = Object.fromEntries(
	Object.entries(HOURS).map(([hour, colors]) => [hour, colors.split(" ").map(toLab)])
) as Record<Hour, Lab[]>;

export const COLORS = 21;

/** The colors of a moment, and how much of night it has. */
export function paletteAt(minutes: number): { colors: Lab[]; night: number; day: number } {
	const next = SKIES.findIndex(([, , to]) => minutes <= to);
	const [hour, from] = SKIES[next];
	const before = SKIES[next - 1] ?? SKIES[next];
	const raw = minutes < from ? (minutes - before[2]) / (from - before[2]) : 1;
	const share = raw * raw * (3 - 2 * raw);
	const amount = (name: Hour) =>
		(hour === name ? share : 0) + (before[0] === name && share < 1 ? 1 - share : 0);
	return {
		colors: PALETTES[hour].map((color, i) =>
			toRgb(color.map((v, k) => PALETTES[before[0]][i][k] * (1 - share) + v * share) as Lab)
		),
		night: amount("night") + amount("dawn") * 0.55 + amount("dusk") * 0.12,
		day: amount("morning") + amount("day") + amount("afternoon")
	};
}

/** What the masks cover, in the units of the drawing. */
const [LEFT, TOP, WIDE, TALL] = [-240, 330, 2400, 800];

/** Three shapes in one picture, one in each color. */
function mask(ids: string[], width: number): HTMLCanvasElement {
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = Math.round((width * TALL) / WIDE);
	const pen = canvas.getContext("2d", { alpha: false })!;
	pen.scale(width / WIDE, width / WIDE);
	pen.translate(-LEFT, -TOP);
	pen.globalCompositeOperation = "lighter";
	ids.forEach((id, i) => {
		pen.fillStyle = ["#f00", "#0f0", "#00f"][i];
		pen.fill(new Path2D(new RegExp(`id="${id}" d="([^"]+)"`).exec(shapes)![1]));
	});
	return canvas;
}

const VERTEX = `
in vec3 position;
void main() { gl_Position = vec4(position.xy, 0., 1.); }`;

const FRAGMENT = `
uniform vec2 uSize;
uniform vec3 uColor[${COLORS}];
uniform float uScale, uTilt, uTime, uNight, uDay, uGround;
uniform vec2 uLook;
uniform vec4 uSun, uMoon;
uniform sampler2D uRidge, uHills;
out vec4 color;

float hash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float cloud(vec2 p) { float v = 0., a = .5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.; a *= .5; } return v; }

vec3 sky(float y) {
	float at = clamp(y, 0., 1.) * 6.;
	int i = int(min(at, 5.));
	float f = at - float(i);
	return mix(uColor[i], uColor[i + 1], f * f * (3. - 2. * f) * .35 + f * .65);
}

vec3 stars(vec2 p, float size, float amount) {
	vec2 cell = floor(p / size), in_ = fract(p / size) - .5;
	float h = hash(cell);
	if (h > amount) return vec3(0);
	vec2 off = (vec2(hash(cell + 7.), hash(cell + 13.)) - .5) * .7;
	float d = length(in_ - off) * size;
	float r = .55 + 1.1 * pow(hash(cell + 3.), 6.);
	float blink = .7 + .3 * sin(uTime * (1. + 3. * hash(cell + 5.)) + h * 60.);
	return mix(vec3(.75, .84, 1.), vec3(1., .9, .8), hash(cell + 9.)) * blink * smoothstep(r + .9, r - .5, d);
}

// The drawing at a point of the screen, in pixels from the top left. The alpha
// says where there is land, for what flies behind the mountain.
vec4 view(vec2 p) {
	float y = p.y / uSize.y;
	vec3 c = sky(y);
	vec2 toSun = p - uSun.xy, toMoon = p - uMoon.xy;
	float sun = length(toSun), moon = length(toMoon);
	c += uSun.w * vec3(1., .82, .55) * (.5 * exp(-sun / (uSize.y * .1)) + .28 * exp(-sun / (uSize.y * .34)));
	if (uNight > .01) {
		// The Milky Way, as it is seen from up there.
		vec2 q = (p - uSize * vec2(.5, .3)) / uSize.y;
		q = mat2(.82, .57, -.57, .82) * q;
		float band = exp(-q.y * q.y * 16.);
		float dust = cloud(q * vec2(2.2, 5.) + 4.);
		c += uNight * uNight * band * (.10 + .34 * smoothstep(.35, .85, dust)) * mix(vec3(.55, .5, 1.), vec3(1., .72, .86), cloud(q * 3.));
		float fade = smoothstep(.78, .1, y) * uNight;
		c += fade * (stars(p + uLook * 5., 26., .22 + band * .3) * .75 + stars(p + 311. + uLook * 9., 74., .3));
		c += uNight * uMoon.w * vec3(.6, .68, 1.) * .34 * exp(-moon / (uSize.y * .16));
		float disc = smoothstep(uMoon.z + 1., uMoon.z - 1., moon);
		float seas = smoothstep(.42, .7, cloud(toMoon / uMoon.z * 1.7 + 8.));
		c = mix(c, vec3(.98, .97, 1.) - seas * .13 - .1 * smoothstep(.2, 1., moon / uMoon.z), disc * uMoon.w);
	}
	c = mix(c, vec3(1., .985, .9), smoothstep(uSun.z + 1., uSun.z - 1., sun) * min(uSun.w * 1.6, 1.));
	if (uDay > .01) {
		// Clouds cut out of paper, going by.
		vec2 q = vec2((p.x + uLook.x * 16.) / uSize.y, y) * vec2(1.6, 6.5) + vec2(uTime * .008, 0);
		float puff = cloud(q) + .22 * cloud(q * 3.1);
		float where_ = smoothstep(.05, .26, y) * smoothstep(.66, .42, y);
		c = mix(c, mix(uColor[4], vec3(1), .5), smoothstep(.80, .84, puff * (.72 + .5 * where_)) * where_ * uDay * .6);
		c = mix(c, vec3(1), smoothstep(.87, .90, puff * (.72 + .5 * where_)) * where_ * uDay * .7);
	}
	// The nearer the layer, the more it moves with the pointer.
	vec2 unit = (vec2(p.x - uSize.x * .5, p.y - uSize.y - uTilt)) / uScale + vec2(960., 1080.);
	vec2 from = vec2(${LEFT}., ${TOP}.), size = vec2(${WIDE}., ${TALL}.);
	vec2 look = uLook * vec2(1., .5);
	vec2 a = unit + look * 5., b = unit + look * 11., d = unit + look * 22., e = unit + look * 38.;
	float land = 0.;
	float far = texture(uHills, (a - from) / size).r;
	c = mix(c, mix(uColor[7], uColor[8], smoothstep(560., 860., a.y)), far); land = max(land, far);
	vec3 ridge = texture(uRidge, (b - from) / size).rgb;
	float rockY = (b.y - 370.) / 530.;
	c = mix(c, rockY < .45 ? mix(uColor[9], uColor[10], rockY / .45) : mix(uColor[10], uColor[11], min((rockY - .45) / .55, 1.)), ridge.r); land = max(land, ridge.r);
	float snowY = clamp((b.y - 370.) / 370., 0., 1.);
	c = mix(c, snowY < .4 ? mix(uColor[12], uColor[13], snowY / .4) : mix(uColor[13], uColor[14], (snowY - .4) / .6), ridge.g);
	c = mix(c, uColor[15], ridge.b * mix(.58, 0., smoothstep(370., 880., b.y)));
	c = mix(c, uColor[16], .34 * smoothstep(640., 900., b.y));
	float mid = texture(uHills, (d - from) / size).g;
	c = mix(c, mix(uColor[17], uColor[18], smoothstep(780., 1000., d.y)), mid); land = max(land, mid);
	return vec4(c, land);
}

void main() {
	vec2 p = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y);
	vec2 look = uLook * vec2(1., .5);
	vec2 unit = (vec2(p.x - uSize.x * .5, p.y - uSize.y - uTilt)) / uScale + vec2(960., 1080.);
	// The lake begins where the hills end, and gives everything back upside down.
	float deep = unit.y - 893. - look.y * 22.;
	if (deep > 0.) {
		float near = deep / 190.;
		// Waves are long far away and short here: seen from almost the level of the water.
		vec2 wave = vec2(unit.x * .02, 0.) / (.12 + near);
		float ripple = noise(vec2(wave.x, deep * .5 / (.25 + near) - uTime * .8)) - .5;
		ripple += .55 * (noise(vec2(wave.x * 2.3 + 9., deep * 1.1 / (.25 + near) + uTime * 1.1)) - .5);
		vec2 mirror = p;
		mirror.y = p.y - deep * uScale * 1.8 + ripple * (3. + 60. * near) * uScale;
		mirror.x += ripple * (2. + 16. * near) * uScale;
		vec3 c = view(mirror).rgb;
		// Straight down one sees the water itself, and far away only what it mirrors.
		c = mix(c, mix(uColor[18], uColor[20], .45), .1 + .62 * smoothstep(.05, 1.05, near));
		c += uColor[5] * smoothstep(.3, .62, ripple) * .16 * smoothstep(0., .15, near) * smoothstep(1.3, .3, near);
		// Mist where the water meets the land.
		c = mix(c, uColor[16], .3 * exp(-deep / 7.));
		color = vec4(c, 1.);
	} else color = view(p);
	// Two capes in front, at the sides; for the garden, the whole shore.
	vec2 e = unit + look * 38. - vec2(0., mix(62., -6., uGround));
	float cape = texture(uHills, (vec2(e.x, min(e.y, 1070.)) - vec2(${LEFT}., ${TOP}.)) / vec2(${WIDE}., ${TALL}.)).b;
	color = mix(color, vec4(mix(uColor[19], uColor[20], smoothstep(960., 1080., e.y)), 1.), cape);
	// A little grain: long gradients would show steps.
	color.rgb += (hash(gl_FragCoord.xy + fract(uTime)) - .5) / 160.;
}`;

export interface View {
	/** In pixels of the canvas. */
	width: number;
	height: number;
	/** Pixels of the canvas in one of the page. */
	ratio: number;
	minutes: number;
	/** How far down the land goes, in pixels of the page. */
	tilt: number;
	/** 1 brings the ground of the garden to the front of the lake. */
	ground: number;
	/** Where the pointer is, -1 to 1 from the middle. */
	look: readonly [number, number];
	time: number;
}

/** How big a unit of the drawing is on a screen, in pixels of the page. */
export const landScale = (width: number, height: number) =>
	Math.max(width / 1920, (height * 0.66) / 750);

/** The place of the sun or the moon along its way, 0 to 1. */
const orbit = (along: number, width: number, height: number) =>
	[width * (0.56 + along * 0.36), height * (0.66 - Math.sin(Math.PI * along) * 0.52)] as const;

export function createBackdrop(gl: GL, units: [ridge: number, hills: number]) {
	const paint = program(gl, VERTEX, FRAGMENT);
	const width = Math.min(4096, Math.max(2048, Math.round(screen.width * devicePixelRatio * 1.3)));
	texture(gl, units[0], mask(["rock", "snow", "shade"], width));
	texture(gl, units[1], mask(["far", "mid", "near"], width));
	const flat = new Float32Array(COLORS * 3);
	let painted = NaN;
	let now = paletteAt(400);
	return {
		/** The colors of the last moment painted. */
		get colors() {
			return now.colors;
		},
		get day() {
			return now.day;
		},
		draw({ width, height, ratio, minutes, tilt, ground, look, time }: View) {
			if (minutes !== painted) {
				painted = minutes;
				now = paletteAt(minutes);
				flat.set(now.colors.flat());
			}
			const [w, h] = [width / ratio, height / ratio];
			const day = (minutes - 384) / 756;
			const night = ((((minutes - 1180) % 1440) + 1440) % 1440) / 700;
			const [sx, sy] = orbit(day, w, h);
			const [mx, my] = orbit(night, w, h);
			const disc = Math.min(w, h) * 0.036;
			paint.use();
			paint.int("uRidge", units[0]);
			paint.int("uHills", units[1]);
			paint.set("uSize", [width, height]);
			paint.set("uScale", landScale(w, h) * ratio);
			paint.set("uTilt", tilt * ratio);
			paint.set("uLook", look);
			paint.set("uTime", time);
			paint.set("uNight", now.night);
			paint.set("uDay", now.day);
			paint.set("uGround", ground);
			const shine = Math.min(1, Math.max(0, Math.min(day + 0.12, 1.12 - day) / 0.12));
			paint.set("uSun", [sx * ratio, sy * ratio, disc * ratio, shine]);
			const glow = Math.min(1, Math.max(0, Math.min(night, 1 - night) / 0.08));
			paint.set("uMoon", [mx * ratio, my * ratio, disc * 0.9 * ratio, glow]);
			paint.set("uColor[0]", flat);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		}
	};
}
