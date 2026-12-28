// Where the sheets are on the screen, from what was measured once: asking the page on
// every frame makes it lay itself out again.

/** A sheet as the page is laid out; heights from the top of the page. */
export interface Place {
	left: number;
	width: number;
	height: number;
	/** Its top before it sticks, and where it stops, at the end of its section. */
	from: number;
	to: number;
	/** How far down the screen it sticks; without it, it goes with the page. */
	stick?: number;
}

/** Its top on the screen with the page scrolled to `scroll`. */
export const topAt = ({ from, to, stick }: Place, scroll: number) =>
	(stick === undefined ? from : Math.max(from, Math.min(to, scroll + stick))) - scroll;

/** Measures a sheet that sticks by itself, or inside its `.hold`. */
export function placeOf(sheet: HTMLElement, scroll: number): Place {
	const { left, top, width, height } = sheet.getBoundingClientRect();
	const place = { left, width, height, from: top + scroll, to: top + scroll };
	const held = sheet.closest<HTMLElement>(".hold") ?? sheet;
	const style = getComputedStyle(held);
	if (style.position !== "sticky") return place;
	// What sticks is the first thing of its section.
	const section = held.parentElement!;
	const box = section.getBoundingClientRect();
	const own = held.getBoundingClientRect();
	const inside = top - own.top;
	const from = box.top + scroll + Number.parseFloat(getComputedStyle(section).paddingTop) + inside;
	const to = Math.max(from, box.bottom + scroll - own.height + inside);
	return { ...place, from, to, stick: Number.parseFloat(style.top) + inside };
}
