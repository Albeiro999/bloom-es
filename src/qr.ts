// QR codes made here, without a network or a library: byte mode (UTF-8) with error
// correction M, which still reads with 15 % of the code covered.

/** More than this makes squares too small for a phone's camera. */
export const QR_MAX_CHARS = 1200;

export type QrMatrix = boolean[][];
export type WifiSecurity = "WPA" | "WEP" | "nopass";

// Of level M, by version (1 to 40): correction bytes in each block, and blocks.
const ECC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26];
const eccPerBlock = (version: number) => ECC[version - 1] ?? 28;
const BLOCKS = [
	1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26,
	28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49
];

const alignmentCount = (version: number) => (version === 1 ? 0 : Math.floor(version / 7) + 2);

/** Bytes that fit in a version, correction included. */
function totalBytes(version: number): number {
	let modules = (16 * version + 128) * version + 64;
	const marks = alignmentCount(version);
	if (marks) modules -= (25 * marks - 10) * marks - 55;
	if (version >= 7) modules -= 36;
	return modules >> 3;
}

const dataBytes = (version: number) =>
	totalBytes(version) - eccPerBlock(version) * BLOCKS[version - 1];

// Powers of 2 in the field of 256 elements the correction is computed in.
const EXP: number[] = [];
const LOG: number[] = [];
for (let i = 0, x = 1; i < 255; i++) {
	EXP[i] = x;
	LOG[x] = i;
	x = (x << 1) ^ (x > 127 ? 0x11d : 0);
}
const multiply = (a: number, b: number) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

function correction(data: number[], length: number): number[] {
	// The generator polynomial, without its leading 1.
	let divisor = [1];
	for (let i = 0; i < length; i++) {
		const next = [...divisor, 0];
		divisor.forEach((value, j) => (next[j + 1] ^= multiply(value, EXP[i])));
		divisor = next;
	}
	const rest = new Array<number>(length).fill(0);
	for (const byte of data) {
		const factor = byte ^ rest.shift()!;
		rest.push(0);
		for (let i = 0; i < length; i++) rest[i] ^= multiply(divisor[i + 1], factor);
	}
	return rest;
}

/** Data and correction of every block, interleaved the way they are drawn. */
function codewords(bytes: Uint8Array, version: number): number[] {
	const capacity = dataBytes(version);
	const bits: number[] = [];
	const push = (value: number, length: number) => {
		for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
	};
	push(0b0100, 4);
	push(bytes.length, version < 10 ? 8 : 16);
	bytes.forEach((byte) => push(byte, 8));
	push(0, Math.min(4, capacity * 8 - bits.length));
	push(0, -bits.length & 7);
	const data: number[] = [];
	for (let i = 0; i < bits.length; i += 8)
		data.push(bits.slice(i, i + 8).reduce((byte, bit) => (byte << 1) | bit, 0));
	for (let pad = 0xec; data.length < capacity; pad ^= 0xec ^ 0x11) data.push(pad);

	const count = BLOCKS[version - 1];
	const short = Math.floor(capacity / count);
	const longFrom = count - (capacity % count);
	const blocks: number[][] = [];
	for (let i = 0, at = 0; i < count; i++) {
		const end = at + short + (i >= longFrom ? 1 : 0);
		blocks.push(data.slice(at, end));
		at = end;
	}
	const corrections = blocks.map((block) => correction(block, eccPerBlock(version)));
	const interleave = (parts: number[][]) =>
		Array.from({ length: Math.max(...parts.map((part) => part.length)) }, (_, i) =>
			parts.flatMap((part) => (i < part.length ? [part[i]] : []))
		).flat();
	return [...interleave(blocks), ...interleave(corrections)];
}

const MASKS: ((x: number, y: number) => boolean)[] = [
	(x, y) => (x + y) % 2 === 0,
	(_, y) => y % 2 === 0,
	(x) => x % 3 === 0,
	(x, y) => (x + y) % 3 === 0,
	(x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
	(x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
	(x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
	(x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0
];

/** Appends the remainder that protects the format (10 bits) and version (12) marks. */
function withRemainder(value: number, generator: number, length: number): number {
	let rest = value;
	for (let i = 0; i < length; i++) rest = (rest << 1) ^ ((rest >>> (length - 1)) * generator);
	return (value << length) | rest;
}

/** How hard a drawing is to read: long runs, blocks, false corners and uneven ink. */
function penalty(matrix: QrMatrix): number {
	const size = matrix.length;
	let score = 0;
	let dark = 0;
	const columns = matrix.map((_, x) => matrix.map((row) => row[x]));
	for (const line of [...matrix, ...columns]) {
		const text = line.map(Number).join("");
		for (const run of text.match(/0{5,}|1{5,}/g) ?? []) score += run.length - 2;
		score += 40 * (text.match(/(?=10111010000|00001011101)/g)?.length ?? 0);
	}
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			const on = matrix[y][x];
			if (on) dark++;
			if (
				x &&
				y &&
				on === matrix[y][x - 1] &&
				on === matrix[y - 1][x] &&
				on === matrix[y - 1][x - 1]
			)
				score += 3;
		}
	return score + 10 * Math.floor(Math.abs((dark * 20) / (size * size) - 10));
}

/** The squares of the code, true for the dark ones. Null when there is nothing to write or
 * it does not fit. */
export function qrMatrix(text: string): QrMatrix | null {
	const bytes = new TextEncoder().encode(text);
	if (!text || text.length > QR_MAX_CHARS) return null;
	const version =
		BLOCKS.findIndex((_, i) => bytes.length + (i < 9 ? 2 : 3) <= dataBytes(i + 1)) + 1;
	if (!version) return null;

	const size = version * 4 + 17;
	const matrix: QrMatrix = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
	/** What is not data: the mask leaves it alone. */
	const fixed: QrMatrix = matrix.map((row) => [...row]);
	const set = (x: number, y: number, dark: boolean) => {
		if (x < 0 || y < 0 || x >= size || y >= size) return;
		matrix[y][x] = dark;
		fixed[y][x] = true;
	};

	for (let i = 0; i < size; i++) {
		set(6, i, i % 2 === 0);
		set(i, 6, i % 2 === 0);
	}
	for (const [cx, cy] of [
		[3, 3],
		[size - 4, 3],
		[3, size - 4]
	])
		for (let dy = -4; dy <= 4; dy++)
			for (let dx = -4; dx <= 4; dx++) {
				const ring = Math.max(Math.abs(dx), Math.abs(dy));
				set(cx + dx, cy + dy, ring !== 2 && ring !== 4);
			}

	const marks = alignmentCount(version);
	const step = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (marks * 2 - 2)) * 2;
	const centers = Array.from({ length: marks }, (_, i) =>
		i ? size - 7 - (marks - 1 - i) * step : 6
	);
	centers.forEach((cx, i) =>
		centers.forEach((cy, j) => {
			// Three of them would fall on the corners.
			if ((!i && !j) || (!i && j === marks - 1) || (i === marks - 1 && !j)) return;
			for (let dy = -2; dy <= 2; dy++)
				for (let dx = -2; dx <= 2; dx++)
					set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
		})
	);

	const drawFormat = (mask: number) => {
		// Level M is 0b00, so the mask is all the format says.
		const format = withRemainder(mask, 0x537, 10) ^ 0x5412;
		for (let i = 0; i < 15; i++) {
			const dark = ((format >>> i) & 1) === 1;
			if (i < 8) set(8, i < 6 ? i : i + 1, dark);
			else set(i === 8 ? 7 : 14 - i, 8, dark);
			if (i < 8) set(size - 1 - i, 8, dark);
			else set(8, size - 15 + i, dark);
		}
		set(8, size - 8, true);
	};
	drawFormat(0);
	if (version >= 7) {
		const mark = withRemainder(version, 0x1f25, 12);
		for (let i = 0; i < 18; i++) {
			const [far, near] = [size - 11 + (i % 3), Math.floor(i / 3)];
			set(far, near, ((mark >>> i) & 1) === 1);
			set(near, far, ((mark >>> i) & 1) === 1);
		}
	}

	// In zigzag, two columns at a time from the right; the one of the timing marks is skipped.
	const words = codewords(bytes, version);
	let bit = 0;
	for (let right = size - 1; right >= 1; right -= 2) {
		if (right === 6) right = 5;
		const up = ((right + 1) & 2) === 0;
		for (let i = 0; i < size; i++)
			for (const x of [right, right - 1]) {
				const y = up ? size - 1 - i : i;
				if (fixed[y][x] || bit >= words.length * 8) continue;
				matrix[y][x] = ((words[bit >> 3] >>> (7 - (bit & 7))) & 1) === 1;
				bit++;
			}
	}

	const flip = (mask: number) =>
		matrix.forEach((row, y) =>
			row.forEach((_, x) => {
				if (!fixed[y][x] && MASKS[mask](x, y)) row[x] = !row[x];
			})
		);
	const scores = MASKS.map((_, mask) => {
		flip(mask);
		drawFormat(mask);
		const score = penalty(matrix);
		flip(mask);
		return score;
	});
	const best = scores.indexOf(Math.min(...scores));
	flip(best);
	drawFormat(best);
	return matrix;
}

/** White border the readers need around the code, in squares. */
export const QR_MARGIN = 4;

export function qrSvg(matrix: QrMatrix): string {
	const size = matrix.length + QR_MARGIN * 2;
	const path = matrix
		.map((row, y) => {
			let line = "";
			for (let x = 0; x < row.length; x++) {
				if (!row[x]) continue;
				const from = x;
				while (row[x + 1]) x++;
				const width = x - from + 1;
				line += `M${from + QR_MARGIN} ${y + QR_MARGIN}h${width}v1h-${width}z`;
			}
			return line;
		})
		.join("");
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${size}v${size}H0z"/><path d="${path}"/></svg>`;
}

/** What a phone reads as "join this network". */
export function wifiQrPayload(ssid: string, password: string, security: WifiSecurity): string {
	const escape = (value: string) => value.replace(/[\\;,:"]/g, "\\$&");
	const key = security === "nopass" ? "" : `P:${escape(password)};`;
	return `WIFI:T:${security};S:${escape(ssid)};${key};`;
}
