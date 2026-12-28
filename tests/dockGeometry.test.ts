import { expect, test } from "bun:test";
import { rowFit } from "../src/dockGeometry";

/** What the row measures at full size, as Dock.css lays it out. */
const width = (icons: number, dividers: number) =>
	icons * 36 + dividers * 5 + (icons + dividers - 1) * 12;

test("a row with room keeps its size", () => {
	expect(rowFit(1429, 0, 0)).toBe(1);
	expect(rowFit(1429, 12, 1)).toBe(1);
	expect(rowFit(width(28, 2) + 16, 28, 2)).toBe(1);
});

test("a longer row shrinks until it fits between the bar's margins", () => {
	for (const [icons, dividers] of [
		[30, 1],
		[45, 2],
		[80, 2]
	]) {
		const fit = rowFit(1429, icons, dividers);
		expect(fit).toBeLessThan(1);
		expect(fit * width(icons, dividers)).toBeCloseTo(1429 - 16, 6);
	}
});
