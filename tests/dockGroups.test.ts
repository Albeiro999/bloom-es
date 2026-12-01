import { describe, expect, test } from "bun:test";
import { openGroupApps, parseGroups, serializeGroups } from "../src/dockGroups";

describe("parseGroups", () => {
	test("null o vacío da lista vacía", () => {
		expect(parseGroups(null)).toEqual([]);
		expect(parseGroups("[]")).toEqual([]);
	});
	test("JSON válido da grupos", () => {
		const raw = JSON.stringify([{ id: "a", name: "Estudio", apps: ["C:\a.exe", "C:\b.exe"] }]);
		expect(parseGroups(raw)).toEqual([{ id: "a", name: "Estudio", apps: ["C:\a.exe", "C:\b.exe"] }]);
	});
	test("basura da []", () => {
		expect(parseGroups("basura")).toEqual([]);
		expect(parseGroups('{"a":1}')).toEqual([]);
	});
	test("descarta grupos sin apps, sin nombre o sin id", () => {
		const raw = JSON.stringify([
			{ id: "a", name: "Vacío", apps: [] },
			{ id: "b", name: "  ", apps: ["x"] },
			{ id: "", name: "Sin id", apps: ["x"] },
			{ id: "c", name: "Ok", apps: ["x"] }
		]);
		expect(parseGroups(raw).map((g) => g.id)).toEqual(["c"]);
	});
	test("descarta apps que no son string y recorta el nombre", () => {
		const raw = JSON.stringify([{ id: "a", name: "  Ocio  ", apps: ["x", 3, null, "y"] }]);
		expect(parseGroups(raw)).toEqual([{ id: "a", name: "Ocio", apps: ["x", "y"] }]);
	});
	test("un grupo sin apps válidas se descarta", () => {
		expect(parseGroups(JSON.stringify([{ id: "a", name: "N", apps: [1, 2] }]))).toEqual([]);
	});
	test("máximo 12 apps por grupo", () => {
		const apps = Array.from({ length: 20 }, (_, i) => `app${i}`);
		expect(parseGroups(JSON.stringify([{ id: "a", name: "N", apps }]))[0].apps).toHaveLength(12);
	});
	test("ids repetidos: gana el primero", () => {
		const raw = JSON.stringify([
			{ id: "a", name: "Uno", apps: ["x"] },
			{ id: "a", name: "Dos", apps: ["y"] }
		]);
		expect(parseGroups(raw)).toEqual([{ id: "a", name: "Uno", apps: ["x"] }]);
	});
});

describe("serializeGroups", () => {
	test("ida y vuelta", () => {
		const groups = [{ id: "a", name: "Estudio", apps: ["x", "y"] }];
		expect(parseGroups(serializeGroups(groups))).toEqual(groups);
	});
});

describe("openGroupApps", () => {
	test("abre todas en orden y devuelve las que fallaron", async () => {
		const opened: string[] = [];
		const failed = await openGroupApps(["a", "gone", "b"], async (path) => {
			opened.push(path);
			if (path === "gone") throw new Error("not found");
		});
		expect(opened).toEqual(["a", "gone", "b"]);
		expect(failed).toEqual(["gone"]);
	});
	test("si todas abren, no hay fallos", async () => {
		expect(await openGroupApps(["a"], async () => {})).toEqual([]);
	});
});
