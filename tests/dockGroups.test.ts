import { describe, expect, test } from "bun:test";
import {
	addGroupRaw,
	addPins,
	MAX_GROUP_APPS,
	openGroupApps,
	parseGroups,
	pinDrag,
	removeGroupRaw,
	serializeGroups,
	updateGroupRaw,
	withGroupApps
} from "../src/dockGroups";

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
	test("máximo 40 apps por grupo", () => {
		expect(MAX_GROUP_APPS).toBe(40);
		const apps = Array.from({ length: 50 }, (_, i) => `app${i}`);
		expect(parseGroups(JSON.stringify([{ id: "a", name: "N", apps }]))[0].apps).toHaveLength(40);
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

describe("removeGroupRaw / addGroupRaw", () => {
	const big = { id: "big", name: "Grande", apps: Array.from({ length: 14 }, (_, i) => `a${i}`) };
	test("un grupo crudo con 14 apps sobrevive a borrar otro", () => {
		const other = { id: "o", name: "Otro", apps: ["x"] };
		const next = JSON.parse(removeGroupRaw(JSON.stringify([big, other]), "o"));
		expect(next).toEqual([big]);
		expect(next[0].apps).toHaveLength(14);
	});
	test("agregar deja los demas intactos", () => {
		const added = { id: "n", name: "Nuevo", apps: ["y"] };
		expect(JSON.parse(addGroupRaw(JSON.stringify([big]), added))).toEqual([big, added]);
	});
	test("JSON invalido o no array: empieza de cero", () => {
		const g = { id: "n", name: "Nuevo", apps: ["y"] };
		expect(JSON.parse(addGroupRaw("basura", g))).toEqual([g]);
		expect(JSON.parse(addGroupRaw(null, g))).toEqual([g]);
		expect(JSON.parse(addGroupRaw('{"a":1}', g))).toEqual([g]);
		expect(removeGroupRaw("basura", "n")).toBe("[]");
	});
});

describe("updateGroupRaw", () => {
	const a = { id: "a", name: "Uno", apps: ["x"] };
	const b = { id: "b", name: "Dos", apps: ["y"] };
	test("reemplaza por id y deja el orden y los demás intactos", () => {
		const edited = { id: "a", name: "Uno bis", apps: ["x", "z"] };
		expect(JSON.parse(updateGroupRaw(JSON.stringify([a, b]), edited))).toEqual([edited, b]);
	});
	test("id inexistente no cambia nada", () => {
		expect(JSON.parse(updateGroupRaw(JSON.stringify([a]), b))).toEqual([a]);
	});
	test("JSON inválido da []", () => {
		expect(updateGroupRaw("basura", a)).toBe("[]");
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

describe("carpetas", () => {
	const pin = (path: string) => ({ name: path, path, icon: null, is_running: false });
	const empty = { id: "a", name: "N", apps: [], folder: true };

	test("un grupo guardado antes sigue abriendo todo; uno nuevo se despliega", () => {
		const [old, fresh] = parseGroups(
			JSON.stringify([
				{ id: "a", name: "N", apps: ["x"] },
				{ id: "b", name: "M", apps: ["y"], folder: true, pins: [pin("y"), 3] }
			])
		);
		expect(old).toEqual({ id: "a", name: "N", apps: ["x"] });
		expect(fresh.folder).toBe(true);
		expect(fresh.pins).toEqual([pin("y")]);
	});
	test("lo arrastrado vuelve al Dock cuando sale", () => {
		const group = addPins(empty, [pin("x"), pin("y")])!;
		expect(group.apps).toEqual(["x", "y"]);
		const { group: left, freed } = withGroupApps(group, ["X", "z"]);
		expect(left).toMatchObject({ id: "a", folder: true, apps: ["X", "z"], pins: [{ path: "x" }] });
		expect(freed.map((app) => app.path)).toEqual(["y"]);
	});
	test("un grupo lleno no recibe más, y lo repetido no se duplica", () => {
		const apps = Array.from({ length: MAX_GROUP_APPS }, (_, i) => `app${i}`);
		expect(addPins({ ...empty, apps }, [pin("otra")])).toBeNull();
		expect(addPins({ ...empty, apps }, [pin("APP0")])!.apps).toEqual(apps);
	});
	test("en el medio de otro ícono agrupa; más allá, ordena", () => {
		const boxes = [0, 50, 100, 150].map((left) => ({ left, width: 40 }));
		expect(pinDrag(boxes, 0, 20)).toEqual({ to: 0, onto: null });
		expect(pinDrag(boxes, 0, 55)).toEqual({ to: 0, onto: null });
		expect(pinDrag(boxes, 0, 70)).toEqual({ to: 0, onto: 1 });
		expect(pinDrag(boxes, 0, 85)).toEqual({ to: 1, onto: null });
		expect(pinDrag(boxes, 0, 500)).toEqual({ to: 3, onto: null });
		expect(pinDrag(boxes, 3, 105)).toEqual({ to: 2, onto: null });
		expect(pinDrag(boxes, 3, -5)).toEqual({ to: 0, onto: null });
	});
});
