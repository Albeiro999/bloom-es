import { describe, expect, test } from "bun:test";
import {
	addProfileRaw,
	isValidTime,
	parseProfiles,
	removeProfileRaw,
	setRulesRaw,
	type Profile
} from "../src/profiles";

const juegos: Profile = {
	id: "p1",
	name: "Juegos",
	settings: { "bloom-dock-mode": "fixed" },
	pinned_apps: [{ name: "Steam", path: "C:\steam.exe" }],
	rules: [{ kind: "app", exe: "steam.exe" }]
};

describe("parseProfiles", () => {
	test("null, vacío o basura dan lista vacía", () => {
		expect(parseProfiles(null)).toEqual([]);
		expect(parseProfiles("[]")).toEqual([]);
		expect(parseProfiles("basura")).toEqual([]);
		expect(parseProfiles('{"a":1}')).toEqual([]);
	});
	test("descarta perfiles sin id o sin nombre y repetidos", () => {
		const raw = JSON.stringify([
			{ id: "", name: "x" },
			{ id: "a", name: "  " },
			{ id: "b", name: "Ok" },
			{ id: "b", name: "Repetido" }
		]);
		expect(parseProfiles(raw).map((p) => p.name)).toEqual(["Ok"]);
	});
	test("descarta reglas inválidas y completa los campos que faltan", () => {
		const raw = JSON.stringify([
			{ id: "a", name: "A", rules: [{ kind: "x" }, { kind: "app", exe: "a.exe" }, 3] }
		]);
		expect(parseProfiles(raw)).toEqual([
			{ id: "a", name: "A", settings: {}, pinned_apps: null, rules: [{ kind: "app", exe: "a.exe" }] }
		]);
	});
});

describe("edición", () => {
	test("setRulesRaw cambia solo las reglas y conserva ajustes y apps fijadas", () => {
		const raw = addProfileRaw(null, juegos);
		const rules = [{ kind: "time" as const, from: "22:00", to: "06:00" }];
		expect(parseProfiles(setRulesRaw(raw, "p1", rules))).toEqual([{ ...juegos, rules }]);
	});
	test("addProfileRaw agrega y removeProfileRaw quita", () => {
		const raw = addProfileRaw(addProfileRaw(null, juegos), { ...juegos, id: "p2", name: "Otro" });
		expect(parseProfiles(raw).map((p) => p.id)).toEqual(["p1", "p2"]);
		expect(parseProfiles(removeProfileRaw(raw, "p1")).map((p) => p.id)).toEqual(["p2"]);
	});
});

describe("isValidTime", () => {
	test("acepta HH:MM y rechaza lo demás", () => {
		expect(isValidTime("00:00")).toBe(true);
		expect(isValidTime("23:59")).toBe(true);
		expect(isValidTime("24:00")).toBe(false);
		expect(isValidTime("9:00")).toBe(false);
		expect(isValidTime("")).toBe(false);
	});
});
