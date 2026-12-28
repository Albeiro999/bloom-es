// A sheet of glass behind the words: frosted in the middle and clear at the rim,
// where it bends the landscape.
import { program, type GL } from "./gl";

const FRAGMENT = `
uniform sampler2D uScene;
uniform vec2 uSize, uPointer;
uniform vec4 uRect, uTone;
uniform float uRound, uOn, uRatio;
out vec4 color;

void main() {
	vec2 p = gl_FragCoord.xy - uRect.xy;
	vec2 q = abs(p) - uRect.zw + uRound;
	float away = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - uRound;
	if (away > 0.) {
		// Its shadow, a little below.
		vec2 s = abs(p + vec2(0., 14. * uRatio)) - uRect.zw + uRound;
		float shade = length(max(s, 0.)) + min(max(s.x, s.y), 0.) - uRound;
		float rim = clamp(1. - away, 0., 1.) * .5;
		color = vec4(vec3(rim), rim + .26 * exp(-max(shade, 0.) / (20. * uRatio))) * uOn;
		return;
	}
	vec2 out_ = sign(p) * (q.x > 0. && q.y > 0. ? normalize(q) : q.x > q.y ? vec2(1, 0) : vec2(0, 1));
	// The rim is a quarter of a circle: the light leans more the nearer to the edge.
	float into = clamp(-away / (22. * uRatio), 0., 1.);
	float lean = 1. - sqrt(1. - (1. - into) * (1. - into));
	vec2 uv = gl_FragCoord.xy / uSize, bend = -out_ * lean * 74. * uRatio / uSize;
	vec3 c = vec3(0);
	for (int i = 0; i < 8; i++) {
		float a = float(i) * .785 + .3, r = (i % 2 == 0 ? 11. : 24.) * uRatio * into;
		vec2 at = uv + vec2(cos(a), sin(a)) * r / uSize;
		float soft = 1. + 3.4 * into;
		c.r += textureLod(uScene, at + bend * .88, soft).r;
		c.g += textureLod(uScene, at + bend, soft).g;
		c.b += textureLod(uScene, at + bend * 1.14, soft).b;
	}
	c /= 8.;
	// Smoked glass takes more from what is brighter: the words are white.
	c /= 1. + (1. - uTone.r) * into * dot(c, vec3(.3, .6, .1));
	c = mix(c, uTone.rgb, uTone.a * (.35 + .65 * into));
	// The light of the page comes from the top left, and one more from the pointer.
	float line = smoothstep(2.6 * uRatio, .6 * uRatio, -away);
	float lit = max(dot(out_, normalize(vec2(-.5, .86))), 0.) + .55 * max(dot(out_, normalize(vec2(.5, -.86))), 0.);
	float near = exp(-length(gl_FragCoord.xy - uPointer) / (150. * uRatio));
	c += line * (.16 + .62 * lit + near * .9) + lean * .16 * lit;
	c += near * .07 * into;
	color = vec4(c, 1.) * uOn;
}`;

export interface Pane {
	/** In pixels of the page, from the top left. */
	rect: { left: number; top: number; width: number; height: number };
	/** 0 is not there yet, 1 is whole. */
	on: number;
}

export function createPanes(gl: GL, scene: number) {
	const paint = program(
		gl,
		`in vec3 position;
uniform vec2 uSize;
uniform vec4 uRect;
uniform float uRatio;
void main() {
	vec2 at = uRect.xy + position.xy * (uRect.zw + 70. * uRatio);
	gl_Position = vec4(at / uSize * 2. - 1., 0., 1.);
}`,
		FRAGMENT
	);
	const corners = gl.createVertexArray();
	gl.bindVertexArray(corners);
	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(
		gl.ARRAY_BUFFER,
		new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]),
		gl.STATIC_DRAW
	);
	gl.enableVertexAttribArray(0);
	gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
	gl.bindVertexArray(null);
	return (
		panes: Pane[],
		size: readonly [number, number],
		ratio: number,
		pointer: readonly [number, number],
		tone: readonly [number, number, number, number]
	) => {
		paint.use();
		paint.int("uScene", scene);
		paint.set("uSize", size);
		paint.set("uRatio", ratio);
		paint.set("uPointer", [pointer[0] * ratio, size[1] - pointer[1] * ratio]);
		paint.set("uTone", tone);
		gl.bindVertexArray(corners);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		for (const { rect, on } of panes) {
			if (on <= 0) continue;
			const [w, h] = [(rect.width / 2) * ratio, (rect.height / 2) * ratio];
			paint.set("uRect", [rect.left * ratio + w, size[1] - rect.top * ratio - h, w, h]);
			paint.set("uRound", Math.min(30 * ratio, h));
			paint.set("uOn", on);
			gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
		}
		gl.disable(gl.BLEND);
	};
}
