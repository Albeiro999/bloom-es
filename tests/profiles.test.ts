import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
	addProfileRaw,
	isProfileKey,
	isValidTime,
	NORMAL_PROFILE_ID,
	ownProfile,
	parseProfiles,
	patchProfileRaw,
	profileChanges,
	profileDiff,
	removeProfileRaw,
	setRulesRaw,
	TRIAL_PROFILE_ID,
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

describe("qué viaja en un perfil", () => {
	test("la lista es la misma que la del backend", () => {
		const rust = readFileSync(new URL("../src-tauri/src/profiles.rs", import.meta.url), "utf8");
		const [, list] = /const EXCLUDED: &\[&str\] = &\[([^\]]*)\]/.exec(rust)!;
		const excluded = [...list.matchAll(/"([^"]+)"/g)].map(([, key]) => key);
		expect(excluded.length).toBeGreaterThan(10);
		expect(excluded.filter(isProfileKey)).toEqual([]);
		const [, rest] = /key\.starts_with\("bloom-"\)([\s\S]*?)EXCLUDED\.contains/.exec(rust)!;
		const prefixes = [...rest.matchAll(/!key\.starts_with\("([^"]+)"\)/g)].map(([, key]) => key);
		expect(prefixes.length).toBeGreaterThan(3);
		expect(prefixes.filter((prefix) => isProfileKey(`${prefix}x`))).toEqual([]);
		expect(isProfileKey("bloom-search-history")).toBe(false);
		expect(isProfileKey("bloom-dock-mode")).toBe(true);
		expect(isProfileKey("own-look")).toBe(false);
	});
	test("Normal y la prueba no son perfiles del usuario", () => {
		expect([NORMAL_PROFILE_ID, TRIAL_PROFILE_ID, "", "p1"].map(ownProfile)).toEqual([
			null,
			null,
			null,
			"p1"
		]);
	});
});

describe("cambios de un perfil", () => {
	const normal: Profile = {
		id: NORMAL_PROFILE_ID,
		name: "Normal",
		settings: { "bloom-dock-mode": "smart", "bloom-theme-mode": "dark" },
		pinned_apps: null,
		rules: []
	};
	const noche: Profile = {
		...juegos,
		id: "p2",
		settings: { "bloom-theme-mode": "light", "bloom-dock-lens": "true" }
	};

	test("lo que otro perfil puso vuelve al valor de Normal, o se quita si no tenía", () => {
		const now: Record<string, string> = { ...normal.settings, ...noche.settings };
		const changes = profileChanges([normal, juegos, noche], juegos, (key) => now[key] ?? null);
		expect(changes).toEqual({
			"bloom-dock-mode": "fixed",
			"bloom-theme-mode": "dark",
			"bloom-dock-lens": null
		});
	});
	test("lo que ya está puesto y lo que no viaja quedan afuera", () => {
		const same = { ...juegos, settings: { ...juegos.settings, "bloom-notes-text": "x" } };
		expect(profileChanges([same], same, () => "fixed")).toEqual({});
	});
	test("patchProfileRaw cambia solo ese perfil", () => {
		const raw = addProfileRaw(addProfileRaw(null, normal), juegos);
		const next = patchProfileRaw(raw, "p1", {
			"bloom-dock-mode": null,
			"bloom-dock-lens": "true",
			"bloom-notes-text": "secreto"
		});
		expect(parseProfiles(next)).toEqual([
			normal,
			{ ...juegos, settings: { "bloom-dock-lens": "true" } }
		]);
	});
	test("el resumen dice cuántos y dónde", () => {
		const base = (key: string) => normal.settings[key] ?? null;
		expect(profileDiff(noche, base)).toEqual({ count: 2, areas: ["appearance", "dock"] });
		expect(profileDiff(normal, base).count).toBe(0);
	});
});
