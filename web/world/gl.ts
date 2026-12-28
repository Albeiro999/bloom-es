// The little of WebGL and of matrices that the world needs.

export type GL = WebGL2RenderingContext;

export interface Program {
	use: () => void;
	/** Sets a uniform by name; the length of the value says its type. */
	set: (name: string, value: number | readonly number[] | Float32Array) => void;
	int: (name: string, value: number) => void;
}

export function program(gl: GL, vertex: string, fragment: string): Program {
	const made = gl.createProgram();
	for (const [type, source] of [
		[gl.VERTEX_SHADER, vertex],
		[gl.FRAGMENT_SHADER, fragment]
	] as const) {
		const shader = gl.createShader(type)!;
		gl.shaderSource(shader, `#version 300 es\nprecision highp float;\n${source}`);
		gl.compileShader(shader);
		if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost())
			throw new Error(gl.getShaderInfoLog(shader) ?? "shader");
		gl.attachShader(made, shader);
	}
	// The same places in every program, so that a mesh serves them all.
	["position", "normal", "along", "flower", "part", "tint", "deep"].forEach((name, i) =>
		gl.bindAttribLocation(made, i, name)
	);
	gl.linkProgram(made);
	if (!gl.getProgramParameter(made, gl.LINK_STATUS) && !gl.isContextLost())
		throw new Error(gl.getProgramInfoLog(made) ?? "program");
	const places = new Map<string, WebGLUniformLocation | null>();
	const place = (name: string) => {
		if (!places.has(name)) places.set(name, gl.getUniformLocation(made, name));
		return places.get(name)!;
	};
	return {
		use: () => gl.useProgram(made),
		int: (name, value) => gl.uniform1i(place(name), value),
		set: (name, value) => {
			if (typeof value === "number") return gl.uniform1f(place(name), value);
			if (value.length === 16) return gl.uniformMatrix4fv(place(name), false, value);
			if (value.length === 2) return gl.uniform2fv(place(name), value);
			if (value.length === 4) return gl.uniform4fv(place(name), value);
			gl.uniform3fv(place(name), value);
		}
	};
}

export interface Mesh {
	/** Once, or as many times as there are of what `many` gave it. */
	draw: (times?: number) => void;
	/** Numbers of its own for each copy, in places 3 and on, of these sizes. */
	many: (values: Float32Array, sizes: number[]) => void;
}

/** Points of 7 numbers (place, normal, how far along), joined by threes. */
function mesh(gl: GL, points: number[], order: number[]): Mesh {
	const array = gl.createVertexArray();
	gl.bindVertexArray(array);
	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
	[3, 3, 1].forEach((size, i) => {
		gl.enableVertexAttribArray(i);
		gl.vertexAttribPointer(i, size, gl.FLOAT, false, 28, [0, 12, 24][i]);
	});
	gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(order), gl.STATIC_DRAW);
	gl.bindVertexArray(null);
	let own: WebGLBuffer | undefined;
	return {
		draw: (times) => {
			gl.bindVertexArray(array);
			if (times === undefined) gl.drawElements(gl.TRIANGLES, order.length, gl.UNSIGNED_SHORT, 0);
			else gl.drawElementsInstanced(gl.TRIANGLES, order.length, gl.UNSIGNED_SHORT, 0, times);
		},
		many: (values, sizes) => {
			gl.bindVertexArray(array);
			gl.bindBuffer(gl.ARRAY_BUFFER, (own ??= gl.createBuffer()));
			gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
			const all = sizes.reduce((sum, size) => sum + size, 0);
			let from = 0;
			sizes.forEach((size, i) => {
				gl.enableVertexAttribArray(3 + i);
				gl.vertexAttribPointer(3 + i, size, gl.FLOAT, false, all * 4, from * 4);
				gl.vertexAttribDivisor(3 + i, 1);
				from += size;
			});
			gl.bindVertexArray(null);
		}
	};
}

type Place = readonly [x: number, y: number, z: number];

const across = (a: Place, b: Place): Place => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];

/** A surface of `rows` × `columns` points; `at` gives the place of each. */
export function surface(
	gl: GL,
	rows: number,
	columns: number,
	at: (row: number, column: number) => Place
): Mesh {
	const points: number[] = [];
	const order: number[] = [];
	const step = 1e-3;
	for (let i = 0; i <= rows; i++)
		for (let j = 0; j <= columns; j++) {
			const [r, c] = [i / rows, j / columns];
			// Off the ends, where all the columns meet.
			const near = Math.min(1 - 2 * step, Math.max(2 * step, r));
			const [a, b, e, f] = [
				at(near + step, c),
				at(near - step, c),
				at(near, c + step),
				at(near, c - step)
			];
			const n = across(
				[a[0] - b[0], a[1] - b[1], a[2] - b[2]],
				[e[0] - f[0], e[1] - f[1], e[2] - f[2]]
			);
			const length = Math.hypot(...n) || 1;
			points.push(...at(r, c), n[0] / length, n[1] / length, n[2] / length, r);
			if (i < rows && j < columns) {
				const p = i * (columns + 1) + j;
				const q = p + columns + 1;
				order.push(p, q, p + 1, q, q + 1, p + 1);
			}
		}
	return mesh(gl, points, order);
}

/** The skin of a solid, from how far each point is from it (negative inside): surface nets. */
export function skin(
	gl: GL,
	[from, to]: readonly [Place, Place],
	step: number,
	far: (x: number, y: number, z: number) => number
): Mesh {
	const [nx, ny, nz] = [0, 1, 2].map((k) => Math.ceil((to[k] - from[k]) / step) + 1);
	const at = (i: number, j: number, k: number) => (i * ny + j) * nz + k;
	const field = new Float32Array(nx * ny * nz);
	for (let i = 0; i < nx; i++)
		for (let j = 0; j < ny; j++)
			for (let k = 0; k < nz; k++)
				field[at(i, j, k)] = far(from[0] + i * step, from[1] + j * step, from[2] + k * step);

	const points: number[] = [];
	const order: number[] = [];
	const made = new Int32Array(field.length).fill(-1);
	for (let i = 0; i < nx - 1; i++)
		for (let j = 0; j < ny - 1; j++)
			for (let k = 0; k < nz - 1; k++) {
				let inside = 0;
				for (let c = 0; c < 8; c++)
					if (field[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))] < 0) inside++;
				if (inside === 0 || inside === 8) continue;
				// One point for each box that the skin crosses, taken to the skin itself.
				let p = [i, j, k].map((n, axis) => from[axis] + (n + 0.5) * step);
				let n = [0, 0, 1];
				for (let turn = 0; turn < 2; turn++) {
					const [x, y, z] = p;
					const slope = [
						far(x + 1, y, z) - far(x - 1, y, z),
						far(x, y + 1, z) - far(x, y - 1, z),
						far(x, y, z + 1) - far(x, y, z - 1)
					];
					const length = Math.hypot(...slope) || 1;
					n = slope.map((v) => v / length);
					const off = far(x, y, z);
					p = p.map((v, axis) => v - n[axis] * off);
				}
				made[at(i, j, k)] = points.length / 7;
				points.push(...p, ...n, 0);
			}
	// A tile across every edge with one end inside, between the four boxes around it.
	const edge = (one: number, other: number, a: number, b: number, c: number, d: number) => {
		if (field[one] < 0 === field[other] < 0) return;
		if (field[one] < 0) order.push(a, b, c, a, c, d);
		else order.push(a, c, b, a, d, c);
	};
	for (let i = 1; i < nx - 1; i++)
		for (let j = 1; j < ny - 1; j++)
			for (let k = 1; k < nz - 1; k++) {
				const box = (x: number, y: number, z: number) => made[at(i - x, j - y, k - z)];
				const here = at(i, j, k);
				edge(here, at(i + 1, j, k), box(0, 1, 1), box(0, 0, 1), box(0, 0, 0), box(0, 1, 0));
				edge(here, at(i, j + 1, k), box(1, 0, 1), box(1, 0, 0), box(0, 0, 0), box(0, 0, 1));
				edge(here, at(i, j, k + 1), box(1, 1, 0), box(0, 1, 0), box(0, 0, 0), box(1, 0, 0));
			}
	return mesh(gl, points, order);
}

export function texture(gl: GL, unit: number, source: TexImageSource | null, mips = true) {
	const made = gl.createTexture();
	gl.activeTexture(gl.TEXTURE0 + unit);
	gl.bindTexture(gl.TEXTURE_2D, made);
	if (source) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
	if (source && mips) gl.generateMipmap(gl.TEXTURE_2D);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	gl.texParameteri(
		gl.TEXTURE_2D,
		gl.TEXTURE_MIN_FILTER,
		mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR
	);
	return made;
}

// ── Matrices, by columns ──

export type Matrix = Float32Array;

export function times(a: Matrix, b: Matrix): Matrix {
	const out = new Float32Array(16);
	for (let c = 0; c < 4; c++)
		for (let r = 0; r < 4; r++)
			out[c * 4 + r] =
				a[r] * b[c * 4] +
				a[4 + r] * b[c * 4 + 1] +
				a[8 + r] * b[c * 4 + 2] +
				a[12 + r] * b[c * 4 + 3];
	return out;
}

export const move = (x: number, y: number, z = 0) =>
	new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);

export const grow = (x: number, y = x, z = x) =>
	new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);

/** A turn around one of the axes, in radians. */
export function turn(axis: "x" | "y" | "z", angle: number): Matrix {
	const [c, s] = [Math.cos(angle), Math.sin(angle)];
	if (axis === "x") return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
	if (axis === "y") return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
	return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

/** Sees the plane z = 0 at the size of the page, one unit a pixel, from `distance`. */
export function lens(width: number, height: number, distance: number): Matrix {
	const [near, far] = [distance / 10, distance * 6];
	return times(
		new Float32Array([
			(2 * distance) / width,
			0,
			0,
			0,
			0,
			(2 * distance) / height,
			0,
			0,
			0,
			0,
			(far + near) / (near - far),
			-1,
			0,
			0,
			(2 * far * near) / (near - far),
			0
		]),
		move(0, 0, -distance)
	);
}
