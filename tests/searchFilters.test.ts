import { expect, test } from "bun:test";
import type { AppInfo } from "../src/dockApps";
import { isHelper, joinPrograms, pinnedPrograms } from "../src/search/programs";

const app = (name: string, extra: Partial<AppInfo> = {}): AppInfo => ({
	name,
	path: `C:\\Menu\\${name}.lnk`,
	icon: null,
	is_running: false,
	...extra
});

test("uninstallers, manuals and licenses, in any language", () => {
	for (const name of [
		"Uninstall Foo",
		"Desinstalar Foo",
		"Foo deinstallieren",
		"Désinstaller Foo",
		"Disinstalla Foo",
		"Удалить Foo",
		"Foo Readme",
		"Léeme",
		"LISEZ-MOI",
		"Manual de Foo",
		"Foo Handbuch",
		"Foo Help",
		"Ayuda de Foo",
		"Foo Hilfe",
		"Foo License",
		"Licencia",
		"Foo Website",
		"Sitio web de Foo"
	])
		expect([name, isHelper(app(name))]).toEqual([name, true]);
});
test("also by the file they open", () => {
	for (const executable of [
		"C:\\Foo\\unins000.exe",
		"C:\\Foo\\foo.chm",
		"C:\\Foo\\notes.TXT",
		"unins001.exe"
	])
		expect(isHelper(app("Foo", { executable }))).toBe(true);
});
test("programs that only look like one stay", () => {
	for (const name of [
		"Helper",
		"HelpNDoc",
		"Manuales Plus",
		"Revo Uninstaller",
		"Visual Studio Installer",
		"Discord",
		"WebSite-Watcher X".replace("Site-", "site")
	])
		expect([name, isHelper(app(name))]).toEqual([name, false]);
	// From the Store: none of them is an uninstaller.
	expect(isHelper(app("Obtener ayuda", { path: "Microsoft.GetHelp_8wekyb3d8bbwe!App" }))).toBe(
		false
	);
});
test("one that is open or on the Dock is still found", () => {
	const manual = app("Manual");
	expect(joinPrograms([app("Foo"), manual], [], []).map(({ name }) => name)).toEqual(["Foo"]);
	expect(pinnedPrograms([manual], joinPrograms([manual], [], []))).toEqual([manual]);
	const open = {
		...manual,
		is_running: true,
		hwnd: 1,
		all_hwnds: [[1, "x"]] as [number, string][]
	};
	expect(joinPrograms([manual], [open], [])).toHaveLength(1);
});
