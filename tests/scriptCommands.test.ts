import { beforeAll, describe, expect, test } from "bun:test";
import { setLocale } from "../src/i18n";
import { buildRows, outputRow, type SearchData } from "../src/search/results";
import {
	findScript,
	outcomeOf,
	type ScriptCommand,
	type ScriptRunResult
} from "../src/search/scripts";

beforeAll(() => setLocale("es"));

const ip: ScriptCommand = {
	id: "ip.ps1",
	title: "IP pública",
	keywords: ["address", "red"],
	mode: "clipboard",
	filename: "ip.ps1",
	kind: "ps1"
};
const hello: ScriptCommand = {
	id: "hola.py",
	title: "Saludar",
	keywords: ["hola", "hola mundo"],
	mode: "toast",
	arg1: "Nombre",
	filename: "hola.py",
	kind: "py"
};

const search = (query: string, extra: Partial<SearchData> = {}): SearchData => ({
	query,
	now: 0,
	locale: "es-BO",
	hour12: false,
	history: {},
	programs: [],
	pinned: [],
	actions: [],
	pages: [],
	files: [],
	engine: "google",
	scripts: [ip, hello],
	...extra
});
const scripts = (query: string) =>
	buildRows(search(query)).filter(({ id }) => id.startsWith("script:"));

describe("finding a script", () => {
	test("by its title or its other names, whatever the accents", () => {
		expect(findScript("ip publica", ip)?.script).toBe(ip);
		expect(findScript("address", ip)).not.toBeNull();
		expect(findScript("zanahoria", ip)).toBeNull();
	});

	test("what follows its name is its argument, only when it asks for one", () => {
		expect(findScript("saludar Ana María", hello)?.arg).toBe("Ana María");
		// The longest of its names.
		expect(findScript("hola mundo Ana", hello)?.arg).toBe("Ana");
		expect(findScript("hola Ana", hello)?.arg).toBe("Ana");
		expect(findScript("saludar ", hello)?.arg).toBeUndefined();
		expect(findScript("ip publica ahora", ip)?.arg).toBeUndefined();
	});
});

describe("its row", () => {
	test("says that it is a script, and which file it runs", () => {
		const [row] = scripts("ip publica");
		expect(row.badge).toBe("Script local");
		expect(row.subtitle).toBe("ip.ps1");
		expect(row.action).toEqual({ kind: "script", script: ip, arg: undefined });
	});

	test("without what it asks for it is not run: its name is left written", () => {
		const [row] = scripts("saludar");
		expect(row.action).toEqual({ kind: "fill", text: "Saludar " });
		expect(row.subtitle).toContain("Nombre");
		expect(scripts("saludar Ana")[0].action).toEqual({ kind: "script", script: hello, arg: "Ana" });
	});

	test("with the scripts off there is none", () => {
		const rows = buildRows(search("saludar", { scripts: [] }));
		expect(rows.some(({ badge }) => badge)).toBe(false);
	});
});

describe("once it has run", () => {
	const result = (extra: Partial<ScriptRunResult>): ScriptRunResult => ({
		ok: true,
		stdout: "",
		stderr: "",
		exit_code: 0,
		...extra
	});

	test("each mode does its own with what it wrote", () => {
		const wrote = result({ stdout: "  10.0.0.2\r\n" });
		expect(outcomeOf("clipboard", wrote)).toEqual({ kind: "copy", text: "10.0.0.2" });
		expect(outcomeOf("toast", wrote)).toEqual({ kind: "show", text: "10.0.0.2" });
		expect(outcomeOf("silent", wrote)).toEqual({ kind: "close" });
		// What was copied before is not replaced with nothing.
		expect(outcomeOf("clipboard", result({}))).toEqual({ kind: "close" });
	});

	test("a failure is told in any mode, with its first line", () => {
		const bad = result({ ok: false, exit_code: 2, stdout: "x", stderr: "No network\r\nat line 3" });
		for (const mode of ["silent", "toast", "clipboard"] as const) {
			expect(outcomeOf(mode, bad)).toEqual({ kind: "failed", code: 2, text: "No network" });
		}
	});

	test("what it wrote is shown on one line and copied whole", () => {
		const row = outputRow(hello, "uno\ndos");
		expect(row.title).not.toContain("\n");
		expect(row.action).toEqual({ kind: "copy", text: "uno\ndos" });
	});
});
