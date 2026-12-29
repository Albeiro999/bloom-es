import { expect, test } from "bun:test";
import { appOfKey, parseNames, programName, siteOf } from "../src/settings/lists";

test("a list that is not one is empty, and nothing in it repeats", () => {
	expect(parseNames('["a","b","a",3,""]')).toEqual(["a", "b"]);
	for (const raw of [null, "", "{}", "[", '"a"']) expect(parseNames(raw)).toEqual([]);
});

test("a program is the same one however it is written", () => {
	for (const text of ["obs64", " OBS64.exe ", '"C:\\Program Files\\OBS\\obs64.exe"', "bin/obs64"])
		expect(programName(text)).toBe("obs64.exe");
	expect(programName("  ")).toBe("");
});

test("of a private address only its site is seen", () => {
	const secret = "calendar.google.com/calendar/ical/me%40mail.com/private-1234/basic.ics";
	expect(siteOf(`https://${secret}`)).toBe("calendar.google.com");
	expect(siteOf(`webcal://www.${secret}`)).toBe("calendar.google.com");
	expect(siteOf("not an address")).toBe("");
});

test("the key of an icon says its app", () => {
	expect(appOfKey("C:\\Apps\\Code.exe")).toBe("Code");
	expect(appOfKey("C:\\Apps\\chrome.exe:whatsapp web")).toBe("whatsapp web");
	expect(appOfKey("C:\\Menu\\Notas.lnk")).toBe("Notas");
	expect(appOfKey("Microsoft.WindowsTerminal_8wekyb3d8bbwe!App")).toBe(
		"Microsoft.WindowsTerminal_8wekyb3d8bbwe!App"
	);
});
