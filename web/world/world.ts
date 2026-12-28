// The world behind the page: the landscape, the word Bloom and two flowers that go
// along with whoever visits, from one hour to the next.
import { smooth } from "../story";
import { createBackdrop } from "./backdrop";
import { createGarden, type Plant } from "./garden";
import { createGlass, FINISH, hex, type Color } from "./glass";
import { createPanes, type Pane } from "./pane";
import { grow, lens, move, program as compile, texture, times, turn, type Matrix } from "./gl";

const SCENE = 0;
const SYMBOL = 3;
const ATLAS = 4;

const mix = (a: Color, b: Color, f: number) =>
	a.map((v, i) => v + (b[i] - v) * f) as unknown as Color;

/** A program's flower, ready to be blown. */
export interface FlowerLook {
	petals: Color[];
	finish: keyof typeof FINISH;
	/** Its symbol, drawn on nothing. */
	symbol: HTMLCanvasElement;
	/** The color of the middle. */
	heart: Color;
	deep: Color;
}

/** Where a flower is and how, in pixels of the page from the top left. */
export interface Pose {
	x: number;
	y: number;
	/** From the middle to the tip of a petal. */
	size: number;
	/** 0 is a bud and 1 wide open. */
	open: number;
	turn: number;
	/** Whether the land hides it. */
	behind: number;
	glow: number;
	/** 1 looks with its eye; 0 shows a program's symbol. */
	eye: number;
}

export interface Moment {
	minutes: number;
	tilt: number;
	/** The box of the word: left, top and width. */
	word: readonly [x: number, y: number, width: number];
	flowers: readonly [Pose, Pose];
	/** The music now, 0 to 1. */
	beat: number;
	/** Where the flowers look; without it, at the pointer. */
	gaze?: readonly [x: number, y: number];
	panes: Pane[];
	/** Whether the flowers are behind the panes, which then bend and blur them. */
	behindGlass: boolean;
	/** How much of the garden is out, 0 to 1, and how far up the page has taken it. */
	grown: number;
	lift: number;
}

const DUSK: Color = [0.1, 0.06, 0.21];
/** Those of Bloom's own flower, as in src/components/BloomFlower.tsx, which brings React. */
export const PETALS = [
	"#5b7cff",
	"#7d6bff",
	"#a45cf0",
	"#c850c0",
	"#e8557f",
	"#ff7a62",
	"#ff9a52",
	"#ff7a62",
	"#e8557f",
	"#c850c0",
	"#a45cf0",
	"#7d6bff"
];
const PETAL_COLORS = PETALS.map(hex);
const ease = (x: number) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;
/** Past the end and back, as something with weight. */
const spring = (x: number) =>
	x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.exp(-6.2 * x) * Math.cos(7.4 * x);

export function createWorld(canvas: HTMLCanvasElement, still: boolean) {
	const wish = { alpha: false, powerPreference: "high-performance" } as const;
	const card = canvas.getContext("webgl2", {
		...wish,
		antialias: true,
		failIfMajorPerformanceCaveat: true
	});
	const gl = card ?? canvas.getContext("webgl2", { ...wish, antialias: false });
	if (!gl) return null;
	// No graphics card, or a browser told not to use it: the processor draws, with fewer
	// pixels and less often. Firefox ignores that option, but it says who draws.
	const soft = !card || /basic render|llvmpipe|swiftshader/i.test(gl.getParameter(gl.RENDERER));

	const backdrop = createBackdrop(gl, [1, 2]);
	const glass = createGlass(gl, { scene: SCENE, symbol: SYMBOL });
	const drawPanes = createPanes(gl, SCENE);
	const picture = texture(gl, SCENE, null);
	texture(gl, SYMBOL, null);
	texture(gl, ATLAS, null);
	const garden = createGarden(gl, { scene: SCENE, symbol: ATLAS });
	const target = gl.createFramebuffer();
	// The garden joins the picture, so that the glass in front blurs it too. Its
	// edges need several samples per pixel, which a texture cannot have.
	const sharp = gl.createFramebuffer();
	const [ink, depth] = [gl.createRenderbuffer(), gl.createRenderbuffer()];
	const samples = soft ? 0 : Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
	const buffer = (kept: WebGLRenderbuffer, format: number, attachment: number) => {
		gl.bindRenderbuffer(gl.RENDERBUFFER, kept);
		gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, width, height);
		gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attachment, gl.RENDERBUFFER, kept);
	};
	let sharpSize = "";
	const screenful = gl.createVertexArray();
	gl.bindVertexArray(screenful);
	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), gl.STATIC_DRAW);
	gl.enableVertexAttribArray(0);
	gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
	gl.bindVertexArray(null);

	const copy = compile(
		gl,
		"in vec3 position; out vec2 at; void main() { at = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }",
		"in vec2 at; uniform sampler2D uScene; out vec4 color; void main() { color = vec4(textureLod(uScene, at, 0.).rgb, 1.); }"
	);

	let [width, height] = [0, 0];
	// Sharp on a good computer; it gives up detail before it gives up smoothness.
	let quality = soft ? 0.6 : Math.min(devicePixelRatio, 1.5);
	/** The size of the view, in pixels of the page. */
	let [wide, tall] = [innerWidth, innerHeight];
	/** That of the canvas: asked for on every frame, the page would be laid out each time. */
	let room = [canvas.clientWidth, canvas.clientHeight] as const;
	new ResizeObserver(() => {
		room = [canvas.clientWidth, canvas.clientHeight];
	}).observe(canvas);
	const resize = (viewWidth: number, viewHeight: number) => {
		[wide, tall] = [viewWidth, viewHeight];
		const [w, h] = [Math.round(wide * quality), Math.round(tall * quality)];
		if (w === width && h === height) return;
		[width, height] = [w, h];
		canvas.width = w;
		canvas.height = h;
		gl.activeTexture(gl.TEXTURE0 + SCENE);
		gl.bindTexture(gl.TEXTURE_2D, picture);
		const levels = Math.floor(Math.log2(Math.max(w, h)));
		for (let i = 0; i <= levels; i++)
			gl.texImage2D(
				gl.TEXTURE_2D,
				i,
				gl.RGBA8,
				Math.max(1, w >> i),
				Math.max(1, h >> i),
				0,
				gl.RGBA,
				gl.UNSIGNED_BYTE,
				null
			);
		gl.bindFramebuffer(gl.FRAMEBUFFER, target);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, picture, 0);
	};

	let program: FlowerLook | null = null;
	let coming: FlowerLook | null = null;
	let flipped = -9;
	const pointer = { x: 0, y: 0, atX: 0, atY: 0, pageX: innerWidth / 2, pageY: innerHeight * 0.8 };
	const follow = ({ clientX, clientY }: PointerEvent) => {
		pointer.pageX = clientX;
		pointer.pageY = clientY;
	};
	addEventListener("pointermove", follow);
	// A finger does not move before it touches.
	addEventListener("pointerdown", follow);

	const drawFlower = (
		pose: Pose,
		index: number,
		time: number,
		{ beat, gaze = [pointer.pageX, pointer.pageY] }: Moment,
		born: number,
		eye: Matrix
	) => {
		if (pose.size < 1) return;
		const page = [pose.x - wide / 2, tall / 2 - pose.y] as const;
		// It turns all the way when the program changes, and changes when it is seen on edge.
		const flip = still ? 1 : Math.min(1, (time - flipped) / 0.9);
		const face = pose.eye > 0.5 ? 1 - pose.eye : -pose.eye;
		const spun = (1 - ease(flip)) * Math.PI * 2 * (1 - pose.eye) + face * Math.PI;
		if (coming && (flip > 0.37 || still || pose.eye > 0.5) && index === 0) {
			program = coming;
			coming = null;
			gl.activeTexture(gl.TEXTURE0 + SYMBOL);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, program.symbol);
			gl.generateMipmap(gl.TEXTURE_2D);
			glass.begin(light(eye, time));
		}
		const sway = still ? 0 : Math.sin(time * 0.9 + index * 2.1);
		const board = times(
			move(page[0], page[1] + sway * pose.size * 0.03 * (1 - pose.behind)),
			times(
				turn("y", pointer.atX * 0.32 + spun + sway * 0.05),
				turn("x", pointer.atY * 0.24 - 0.04)
			)
		);
		const place = times(board, turn("z", pose.turn + sway * 0.04 * (1 - pose.behind)));
		const shown = index === 0 && pose.eye < 0.5 ? program : null;
		const colors = shown?.petals ?? PETAL_COLORS;
		const count = colors.length;
		const finish = shown ? FINISH[shown.finish] : 0;
		const broad = Math.min(2.6, Math.max(0.72, 12.6 / count));
		for (let i = 0; i < count; i++) {
			const birth = spring((born - 0.42 - i * 0.036 - index * 0.14) / 0.95);
			const open = pose.open * birth;
			const fold = (1 - open) * 1.32 - 0.1 + (still ? 0 : Math.sin(time * 1.3 + i * 1.9) * 0.025);
			const pulse = 1 + beat * (0.1 + 0.1 * Math.sin(i * 2.4 + index));
			const petal = times(
				times(place, turn("z", (-i / count) * Math.PI * 2 - (1 - birth) * 1.2)),
				times(
					times(move(0, pose.size * 0.1, (i % 2) * -0.07 * pose.size), turn("x", fold)),
					times(
						turn("y", 0.2),
						grow(
							pose.size * 0.9 * broad * birth,
							pose.size * 0.9 * pulse * birth,
							pose.size * 0.9 * birth
						)
					)
				)
			);
			glass.petal(petal, {
				tint: colors[i],
				deep: mix(colors[i], shown?.deep ?? DUSK, shown ? 0.55 : 0.5),
				finish,
				milk: 0.3,
				bend: pose.size * 0.5,
				solid: 0.95,
				behind: pose.behind,
				glow: pose.glow
			});
		}
		const wake = spring((born - 1.15 - index * 0.1) / 0.8);
		if (shown) {
			const side = pose.size * 0.52;
			glass.heart(times(board, times(move(0, 0, pose.size * 0.16), grow(side, side, side * 0.5))), {
				tint: shown.heart,
				deep: shown.deep,
				finish,
				milk: 0.7,
				bend: side * 0.5,
				glow: pose.glow * 0.6
			});
			return;
		}
		const round = pose.size * 0.4;
		const lid = blink(time, pose.glow);
		const [dx, dy] = [gaze[0] - pose.x, pose.y - gaze[1]];
		const far = Math.max(pose.size * 2.2, Math.hypot(dx, dy));
		// Petals that close come forward, and the eye with them.
		const front = pose.size * 0.36 * (1 - pose.open);
		// The lid is behind, for when the eye shuts.
		const cover = round * 0.97 * wake;
		glass.ball(
			times(board, times(move(0, 0, front + round * 0.4), grow(cover, cover, cover * 0.7))),
			{
				tint: PETAL_COLORS[2],
				deep: PETAL_COLORS[1],
				milk: 0.85,
				behind: pose.behind,
				glow: pose.glow * 0.7
			}
		);
		// What is left of a shut eye is a disc: leaning, its edge draws the curve of the lashes.
		const shut = 1 - lid;
		const rim = round * wake * (1 - shut * 0.1);
		glass.eye(
			times(
				board,
				times(
					times(move(0, 0, front + round * 0.55), turn("x", shut * 0.55)),
					grow(rim, rim * lid, rim * 0.8)
				)
			),
			{ tint: PETAL_COLORS[2], deep: DUSK, behind: pose.behind },
			[(dx / far) * 0.85, (dy / far) * 0.85, lid]
		);
	};

	// Every few seconds, both at once; asleep they stay shut.
	const blink = (time: number, asleep: number) => {
		if (still) return 1 - Math.min(1, asleep * 2.4) * 0.9;
		const into = time % 5.2;
		const shut = into < 0.2 ? 1 - Math.sin((into / 0.2) * Math.PI) * 0.92 : 1;
		return Math.min(shut, 1 - Math.min(1, asleep * 2.4) * 0.9);
	};

	const light = (eye: Matrix, time: number) => {
		const colors = backdrop.colors;
		return {
			eye,
			camera: [0, 0, tall * 1.7] as unknown as Color,
			size: [width, height] as const,
			ratio: quality,
			zenith: colors[1],
			horizon: colors[4],
			ground: colors[18],
			lamp: mix([1, 1, 1], colors[5], 0.45),
			time
		};
	};

	const started = performance.now();
	let last = started;
	let slow = 0;
	// Until where it gives up detail, what a slow frame is, in milliseconds, and how many
	// in a row it bears.
	const [least, late, lost, patience] = soft ? [0.35, 60, 2000, 8] : [0.65, 40, 200, 24];
	const paint = (moment: Moment, time: number, born: number) => {
		gl.bindVertexArray(screenful);
		gl.viewport(0, 0, width, height);
		gl.bindFramebuffer(gl.FRAMEBUFFER, target);
		backdrop.draw({
			width,
			height,
			ratio: quality,
			minutes: moment.minutes,
			tilt: moment.tilt,
			ground: moment.grown,
			look: [pointer.atX, pointer.atY],
			time
		});
		gl.activeTexture(gl.TEXTURE0 + SCENE);
		gl.bindTexture(gl.TEXTURE_2D, picture);
		gl.generateMipmap(gl.TEXTURE_2D);
		const eye = lens(wide, tall, tall * 1.7);
		const onto = (frame: WebGLFramebuffer | null) => {
			gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
			gl.clear(gl.DEPTH_BUFFER_BIT);
			gl.bindVertexArray(screenful);
			copy.use();
			copy.int("uScene", SCENE);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};
		const flowers = () =>
			moment.flowers.forEach((pose, i) => drawFlower(pose, i, time, moment, born, eye));
		if (moment.grown > 0 || moment.behindGlass) {
			gl.bindFramebuffer(gl.FRAMEBUFFER, sharp);
			if (sharpSize !== `${width} ${height}`) {
				sharpSize = `${width} ${height}`;
				buffer(ink, gl.RGBA8, gl.COLOR_ATTACHMENT0);
				buffer(depth, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT);
			}
			onto(sharp);
			glass.begin(light(eye, time));
			if (moment.behindGlass) flowers();
			if (moment.grown > 0)
				garden.draw(light(eye, time), [wide, tall], moment.grown, moment.lift, [
					pointer.pageX,
					pointer.pageY
				]);
			glass.end();
			gl.bindFramebuffer(gl.READ_FRAMEBUFFER, sharp);
			gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target);
			gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
			// Only what is made of glass in front of it looks at its blurred copies.
			const flowersInFront = !moment.behindGlass && moment.flowers.some(({ size }) => size >= 1);
			if (moment.panes.length || flowersInFront || moment.word[1] < tall) {
				gl.activeTexture(gl.TEXTURE0 + SCENE);
				gl.generateMipmap(gl.TEXTURE_2D);
			}
		}
		onto(null);

		// Clear ice by day, smoked glass by night: the words need one or the other, and
		// not much of what is in between.
		const day = smooth((backdrop.day - 0.35) / 0.3);
		drawPanes(
			moment.panes,
			[width, height],
			quality,
			[pointer.pageX, pointer.pageY],
			[0.05 + day * 0.95, 0.04 + day * 0.96, 0.13 + day * 0.87, 0.5 + day * 0.06]
		);

		glass.begin(light(eye, time));
		const [x, y, across] = moment.word;
		if (y < tall) {
			const unit = across / 1100;
			const board = times(
				times(
					move(x + across / 2 - wide / 2, tall / 2 - y - 172 * unit),
					times(turn("y", pointer.atX * 0.13), turn("x", pointer.atY * 0.09))
				),
				times(grow(unit, unit, unit * 0.8), move(-550, 172))
			);
			for (let i = 0; i < 3; i++) {
				const rise = spring((born - 0.05 - i * 0.09) / 1.1);
				glass.letter(i, times(move(0, (rise - 1) * across * 0.3), board), {
					tint: [1, 1, 1],
					deep: mix([1, 1, 1], backdrop.colors[3], 0.35),
					milk: 0.2,
					bend: 170 * unit,
					behind: 1
				});
			}
		}
		if (!moment.behindGlass) flowers();
		glass.end();
	};

	const now = () => (still ? 0 : (performance.now() - started) / 1000);
	let shown: Moment | undefined;
	return {
		soft,
		/** Changes the program of the first flower. */
		show(look: FlowerLook) {
			coming = look;
			flipped = now();
			if (still && shown) paint(shown, 0, 9);
		},
		plant: (plants: Plant[], symbols: HTMLCanvasElement, columns: number) =>
			garden.plant(plants, symbols, columns),
		/** The flower of the garden under the pointer. */
		under: () =>
			shown && shown.grown > 0.8 ? garden.at(pointer.pageX, pointer.pageY, shown.lift) : undefined,
		/** Whether it has something of its own to finish: its birth, a turn or a look aside. */
		busy: () =>
			now() < 3.5 ||
			now() - flipped < 1 ||
			Math.abs((pointer.pageX / innerWidth) * 2 - 1 - pointer.atX) > 0.004 ||
			Math.abs((pointer.pageY / innerHeight) * 2 - 1 - pointer.atY) > 0.004,
		/** `waited`: it comes after a rest, and not after a slow frame. */
		draw(moment: Moment, waited = false) {
			shown = moment;
			const at = performance.now();
			// Several slow frames in a row: fewer pixels from now on. An iPhone saving
			// battery draws 30 a second however little there is to draw.
			const took = waited ? 0 : at - last;
			slow = took > late && took < lost ? slow + 1 : Math.max(0, slow - 0.5);
			last = at;
			if (slow > patience) {
				slow = 0;
				if (quality > least) quality = Math.max(least, quality * 0.8);
				// Not even so: the still page is better than a slide show.
				else if (soft && took > 160) gl.getExtension("WEBGL_lose_context")?.loseContext();
			}
			resize(...room);
			const follow = still ? 0 : 0.07;
			pointer.atX += ((pointer.pageX / innerWidth) * 2 - 1 - pointer.atX) * follow;
			pointer.atY += ((pointer.pageY / innerHeight) * 2 - 1 - pointer.atY) * follow;
			paint(moment, now(), still ? 9 : now());
		},
		/** The first flower alone over the landscape, in a square picture. */
		photo(size: number): HTMLCanvasElement {
			// It poses: it neither turns nor waits for its new petals.
			flipped = -9;
			const photo = document.createElement("canvas");
			photo.width = photo.height = size;
			const detail = quality;
			quality = size / 720;
			resize(720, 720);
			const before = shown!;
			const [flower] = before.flowers;
			paint(
				{
					...before,
					tilt: 90,
					word: [0, 9999, 720],
					flowers: [
						{ ...flower, x: 360, y: 290, size: 196, eye: 0, turn: 0 },
						{ ...flower, size: 0 }
					],
					panes: [],
					behindGlass: false,
					grown: 0
				},
				now(),
				99
			);
			photo.getContext("2d")!.drawImage(canvas, 0, 0);
			quality = detail;
			resize(...room);
			paint(before, now(), 99);
			return photo;
		}
	};
}

export type World = NonNullable<ReturnType<typeof createWorld>>;
