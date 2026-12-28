import { expect, test } from "bun:test";
import { packHistory, unpackHistory } from "../src/clipboardHistory";

const list = [
	{ text: 'una "clave", con comas\ny líneas', at: 5 },
	{ text: "ñandú 😀", at: 3 }
];

test("the history comes back from the file with its times", () => {
	expect(unpackHistory(packHistory(list), null)).toEqual(list);
	expect(unpackHistory([], null)).toEqual([]);
});

test("what an older Bloom kept goes under it, once", () => {
	const old = JSON.stringify([{ text: "ñandú 😀", at: 1 }, "viejo"]);
	expect(unpackHistory(packHistory(list), old)).toEqual([...list, { text: "viejo", at: 0 }]);
	expect(unpackHistory([], old).map(({ text }) => text)).toEqual(["ñandú 😀", "viejo"]);
});
