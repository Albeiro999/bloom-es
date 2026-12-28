import { describe, expect, test } from "bun:test";
import { parseFlowers, withFlower } from "../src/bloomIcons/flowers";
import { bloomLook, findFlowers, programKey } from "../src/bloomIcons/match";

const flowers = {
	steam: { color: "pink" },
	"mi programa": { symbol: "spotify" },
	discord: { symbol: "real", color: "green" },
	chrome: { symbol: "ya-no-existe" }
};

describe("flowers chosen by hand", () => {
	test("change the petals and keep the symbol", () => {
		const steam = bloomLook("Steam", null, flowers);
		expect(steam.app?.id).toBe("steam");
		expect(steam.app?.colors).not.toEqual(bloomLook("Steam").app!.colors);
	});

	test("give any program any symbol, however its name is written", () => {
		expect(bloomLook("Mi Programa", null, flowers).app?.id).toBe("spotify");
		expect(bloomLook("MI  programa", "C:/x.exe", flowers).app?.id).toBe("spotify");
		expect(bloomLook("Mi Programa").app).toBeNull();
	});

	test("the real icon takes the chosen petals", () => {
		const discord = bloomLook("Discord", null, flowers);
		expect(discord.app).toBeNull();
		expect(discord.app === null && discord.colors?.length).toBe(2);
	});

	test("a symbol that is gone falls back to the program's own flower", () => {
		expect(bloomLook("Chrome", null, flowers).app?.id).toBe("chrome");
	});

	test("without a change nothing is kept", () => {
		expect(withFlower(flowers, "steam", {})).not.toHaveProperty("steam");
		expect(withFlower({}, programKey("Bloc de Notas"), { color: "red" })).toEqual({
			"bloc de notas": { color: "red" }
		});
	});

	test("damaged settings are no flowers", () => {
		for (const raw of [null, "", "x", "[]", "3", '{"a":1}']) expect(parseFlowers(raw)).toEqual({});
	});
});

test("symbols are found by the start of any word", () => {
	expect(findFlowers("visual st").map((app) => app.id)).toContain("vscode");
	expect(findFlowers("isual")).toEqual([]);
	expect(findFlowers("CÁMARA").map((app) => app.id)).toContain("camera");
});
