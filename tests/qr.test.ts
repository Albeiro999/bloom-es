import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { QR_MAX_CHARS, qrMatrix, qrSvg, wifiQrPayload, type QrMatrix } from "../src/qr";

const rows = (matrix: QrMatrix) => matrix.map((row) => row.map(Number).join(""));
const versionOf = (matrix: QrMatrix) => (matrix.length - 17) / 4;

/** Reads a small code (one block, versions 1 to 3) the way a phone does, to see the text come back. */
function readSmall(matrix: QrMatrix): string {
	const size = matrix.length;
	const version = versionOf(matrix);
	let format = 0;
	for (let i = 0; i < 15; i++) {
		const [x, y] = i < 8 ? [size - 1 - i, 8] : [8, size - 15 + i];
		format |= Number(matrix[y][x]) << i;
	}
	const data = (format ^ 0x5412) >> 10;
	expect(data >> 3).toBe(0); // level M
	const masks = [
		(x: number, y: number) => (x + y) % 2,
		(_: number, y: number) => y % 2,
		(x: number) => x % 3,
		(x: number, y: number) => (x + y) % 3,
		(x: number, y: number) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
		(x: number, y: number) => ((x * y) % 2) + ((x * y) % 3),
		(x: number, y: number) => (((x * y) % 2) + ((x * y) % 3)) % 2,
		(x: number, y: number) => (((x + y) % 2) + ((x * y) % 3)) % 2
	];
	const mask = masks[data & 7];
	const reserved = (x: number, y: number) =>
		x === 6 ||
		y === 6 ||
		(x < 9 && y < 9) ||
		(x > size - 9 && y < 9) ||
		(x < 9 && y > size - 9) ||
		(version > 1 && Math.abs(x - (size - 7)) < 3 && Math.abs(y - (size - 7)) < 3);
	let bits = "";
	let up = true;
	for (let right = size - 1; right > 0; right -= 2, up = !up) {
		if (right === 6) right--;
		for (let i = 0; i < size; i++)
			for (const x of [right, right - 1]) {
				const y = up ? size - 1 - i : i;
				if (!reserved(x, y)) bits += Number(matrix[y][x] !== (mask(x, y) === 0));
			}
	}
	expect(bits.slice(0, 4)).toBe("0100");
	const length = parseInt(bits.slice(4, 12), 2);
	const bytes = Array.from({ length }, (_, i) => parseInt(bits.slice(12 + i * 8, 20 + i * 8), 2));
	return new TextDecoder().decode(new Uint8Array(bytes));
}

describe("qrMatrix", () => {
	test("what it writes can be read back, accents and emoji too", () => {
		for (const text of ["a", "https://bloom.bo", "Ñandú, café y té", "日本語 🌸", "🌸🌼🌻"])
			expect(readSmall(qrMatrix(text)!)).toBe(text);
	});

	test("draws the corners, the timing marks and the dark square", () => {
		const code = rows(qrMatrix("hola")!);
		expect(code).toHaveLength(21);
		for (const [i, line] of ["1111111", "1000001", "1011101", "1011101"].entries()) {
			expect(code[i].slice(0, 7)).toBe(line);
			expect(code[i].slice(-7)).toBe(line);
			expect(code[20 - i].slice(0, 7)).toBe(line);
		}
		expect(code[6].slice(6, 15)).toBe("101010101");
		expect(code[13][8]).toBe("1");
	});

	test("grows with the bytes, not with the letters", () => {
		// The most each version holds with level M.
		for (const [version, bytes] of [
			[1, 14],
			[2, 26],
			[6, 106],
			[7, 122],
			[9, 180],
			[10, 213],
			[27, 1125]
		]) {
			expect(versionOf(qrMatrix("x".repeat(bytes))!)).toBe(version);
			expect(versionOf(qrMatrix("x".repeat(bytes + 1))!)).toBe(version + 1);
		}
		expect(versionOf(qrMatrix("ñ".repeat(7))!)).toBe(1);
		expect(versionOf(qrMatrix("ñ".repeat(8))!)).toBe(2);
	});

	// Compared once, square by square, with the generator that npm brings (versions 1 to 29).
	test("the big ones stay as they were checked", () => {
		const digest = (text: string) =>
			createHash("sha256")
				.update(rows(qrMatrix(text)!).join("\n"))
				.digest("hex")
				.slice(0, 16);
		expect(["x".repeat(122), "x".repeat(400), "x".repeat(1200)].map(digest)).toEqual([
			"91c925bdfb77e72b",
			"3ed4282a72f331b1",
			"af9208585f3ad350"
		]);
	});

	test("nothing for an empty text or one that does not fit", () => {
		expect(qrMatrix("")).toBeNull();
		expect(qrMatrix("x".repeat(QR_MAX_CHARS))).not.toBeNull();
		expect(qrMatrix("x".repeat(QR_MAX_CHARS + 1))).toBeNull();
		// 1,200 letters of three bytes: within the letters, over what a code holds.
		expect(qrMatrix("語".repeat(QR_MAX_CHARS))).toBeNull();
	});
});

test("the drawing has the same dark squares, with its white border", () => {
	const matrix = qrMatrix("https://github.com/Albeiro999/bloom-es")!;
	const svg = qrSvg(matrix);
	const size = matrix.length + 8;
	expect(svg).toContain(`viewBox="0 0 ${size} ${size}"`);
	const drawn = matrix.map((row) => row.map(() => false));
	for (const [, x, y, width] of svg.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g))
		drawn[+y - 4].fill(true, +x - 4, +x - 4 + +width);
	expect(drawn).toEqual(matrix);
});

describe("wifiQrPayload", () => {
	test("network with and without password", () => {
		expect(wifiQrPayload("Casa", "clave123", "WPA")).toBe("WIFI:T:WPA;S:Casa;P:clave123;;");
		expect(wifiQrPayload("Plaza", "se ignora", "nopass")).toBe("WIFI:T:nopass;S:Plaza;;");
	});
	test("escapes what has a meaning in the format", () => {
		expect(wifiQrPayload('a;b:c,d\\e"f', "\\;,:", "WPA")).toBe(
			'WIFI:T:WPA;S:a\\;b\\:c\\,d\\\\e\\"f;P:\\\\\\;\\,\\:;;'
		);
	});
});
