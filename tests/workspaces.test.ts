import { describe, expect, test } from "bun:test";
import { byNewest, missingNames, type WorkspaceSpec } from "../src/components/WorkspacePicker";

const space = (id: string, created_at_ms: number): WorkspaceSpec => ({
	id,
	name: id,
	created_at_ms,
	windows: []
});

describe("workspaces", () => {
	test("los más nuevos van primero, sin mutar la lista", () => {
		const list = [space("a", 1), space("b", 3), space("c", 2)];
		expect(byNewest(list).map((item) => item.id)).toEqual(["b", "c", "a"]);
		expect(list.map((item) => item.id)).toEqual(["a", "b", "c"]);
		expect(byNewest([])).toEqual([]);
	});
	test("nombra lo que falta sin carpeta ni .exe", () => {
		expect(missingNames([])).toBe("");
		expect(missingNames(["C:\\Apps\\code.exe", "C:/Tools/Paint.EXE"])).toBe("code, Paint");
		expect(missingNames(["C:\\a\\code.exe", "D:/b/code.exe", "notepad"])).toBe("code, notepad");
	});
});
