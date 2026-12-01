import { describe, expect, test } from "bun:test";
import { applyTransfer, formatMB, type TransferUpdate } from "../src/transfers";

const dl = (over: Partial<TransferUpdate> = {}): TransferUpdate => ({
	id: "a.zip.crdownload",
	kind: "download",
	name: "a.zip",
	bytes: 0,
	percent: null,
	done: false,
	...over
});

describe("formatMB", () => {
	test("un decimal, base 1024", () => {
		expect(formatMB(0)).toBe("0.0");
		expect(formatMB(1048576)).toBe("1.0");
		expect(formatMB(1572864)).toBe("1.5");
	});
});

describe("applyTransfer", () => {
	test("una descarga nueva entra sin velocidad", () => {
		const { list, finished } = applyTransfer([], dl({ bytes: 1048576 }), 1000);
		expect(list).toHaveLength(1);
		expect(list[0].speed).toBeNull();
		expect(finished).toBeNull();
	});

	test("la velocidad sale de los bytes entre dos avisos", () => {
		const first = applyTransfer([], dl({ bytes: 1_000_000 }), 1000).list;
		const { list } = applyTransfer(first, dl({ bytes: 3_000_000 }), 2000);
		expect(list).toHaveLength(1);
		expect(list[0].speed).toBe(2_000_000);
		expect(list[0].bytes).toBe(3_000_000);
	});

	test("segunda muestra 1 s después con +2 MB da ~2 MB/s", () => {
		const first = applyTransfer([], dl({ bytes: 1048576 }), 1000).list;
		const { list } = applyTransfer(first, dl({ bytes: 3 * 1048576 }), 2000);
		expect(formatMB(list[0].speed ?? 0)).toBe("2.0");
	});

	test("la velocidad nunca es negativa", () => {
		const first = applyTransfer([], dl({ bytes: 5000 }), 1000).list;
		expect(applyTransfer(first, dl({ bytes: 100 }), 2000).list[0].speed).toBe(0);
	});

	test("terminar una descarga con bytes la saca y la devuelve como terminada", () => {
		const first = applyTransfer([], dl({ bytes: 5000 }), 1000).list;
		const { list, finished } = applyTransfer(first, dl({ bytes: 9000, done: true }), 2000);
		expect(list).toHaveLength(0);
		expect(finished?.name).toBe("a.zip");
		expect(finished?.bytes).toBe(9000);
	});

	test("una descarga cancelada (done con 0 bytes) se saca sin aviso", () => {
		const first = applyTransfer([], dl({ bytes: 5000 }), 1000).list;
		const { list, finished } = applyTransfer(first, dl({ done: true }), 2000);
		expect(list).toHaveLength(0);
		expect(finished).toBeNull();
	});

	test("una copia que termina se saca sin aviso", () => {
		const copy: TransferUpdate = {
			id: "copy",
			kind: "copy",
			name: "",
			bytes: 0,
			percent: 40,
			done: false
		};
		const first = applyTransfer([], copy, 1000).list;
		expect(first[0].percent).toBe(40);
		const { list, finished } = applyTransfer(first, { ...copy, done: true }, 2000);
		expect(list).toHaveLength(0);
		expect(finished).toBeNull();
	});

	test("done de algo desconocido no rompe", () => {
		const { list, finished } = applyTransfer([], dl({ done: true, bytes: 10 }), 1000);
		expect(list).toHaveLength(0);
		expect(finished?.name).toBe("a.zip");
	});
});
