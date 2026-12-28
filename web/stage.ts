// Puts Bloom's windows on the page. Windows cuts each one to what it draws, so the
// rest of the screen stays clickable: a clip-path does the same to an iframe.
import type { RegionRect } from "../src/windowRegion";
import { emit, host, page, type Label } from "./pc/host";
import { text } from "./text";

(window as unknown as { bloomHost: typeof host }).bloomHost = host;

const PAGES: Record<Label, [file: string, title: string]> = {
	main: ["pc/isla.html", text.frameMain],
	dock: ["pc/dock.html", text.frameDock],
	settings: ["pc/ajustes.html", text.frameSettings]
};

const frames = new Map<Label, HTMLIFrameElement>();

/** The visitor has started to use the page. */
export const touched = new Promise<unknown>((done) => {
	for (const kind of ["scroll", "wheel", "pointerdown", "keydown"])
		addEventListener(kind, done, { once: true, passive: true });
});

/** When the browser has nothing better to do, or as soon as the page is used. */
export const whenIdle = () =>
	Promise.race([
		touched,
		new Promise<unknown>((done) => {
			// Safari does not have it.
			if ("requestIdleCallback" in window) requestIdleCallback(done, { timeout: 1500 });
			else setTimeout(done, 200);
		})
	]);

export function placeWindow(label: Label, where: Element): Promise<void> {
	const [file, title] = PAGES[label];
	const frame = document.createElement("iframe");
	frame.className = `bloom-window is-${label}`;
	frame.title = title;
	// The keyboard would stop where nothing shows it: the page's own buttons move them.
	if (label !== "settings") frame.tabIndex = -1;
	// From en/ the pages of the windows are a folder up.
	frame.src = text.root + file;
	frames.set(label, frame);
	return new Promise((done) => {
		const before = page.ready;
		page.ready = (ready) => {
			before(ready);
			if (ready !== label) return;
			frame.classList.add("is-ready");
			done();
		};
		where.append(frame);
	});
}

/** What a window of Bloom shows. */
export const inside = (label: Label) => frames.get(label)?.contentDocument;

/** Whether the pointer is on a window of Bloom. For a phone it stays on what was touched last. */
export const isOver = (label: Label) =>
	matchMedia("(hover: hover)").matches && (frames.get(label)?.matches(":hover") ?? false);

/** Lets the keyboard into a window of Bloom, for what is typed in it. */
export const focusWindow = (label: Label) => frames.get(label)?.contentWindow?.focus();

const cut = (rects: RegionRect[]) =>
	`path("${rects.map(({ x, y, width, height }) => `M${x} ${y}h${width}v${height}h${-width}z`).join("")}")`;

let dockRegion: RegionRect[] = [];
let dockBar: RegionRect = { x: 0, y: 0, width: 0, height: 0 };
let dockBusy = false;

function cutDock() {
	const frame = frames.get("dock");
	if (!frame || !dockRegion.length) return;
	// The first one is a band as wide as the screen, that Windows lets clicks
	// through. Here it is only the bar, with room above it while the icons grow.
	const [band, ...floating] = dockRegion;
	const [side, above] = dockBusy ? [70, dockBar.y - band.y] : [18, 26];
	frame.style.clipPath = cut([
		{
			x: dockBar.x - side,
			y: dockBar.y - above,
			width: dockBar.width + side * 2,
			height: band.y + band.height - dockBar.y + above
		},
		...floating
	]);
}

page.region = (label, rects) => {
	if (label === "dock") {
		dockRegion = rects;
		cutDock();
	} else if (label === "main") frames.get("main")!.style.clipPath = cut(rects);
};
page.dock = (bar, busy) => {
	dockBar = bar;
	dockBusy = busy;
	cutDock();
};

// A press outside closes the Dock's menus, and leaving the Island lets it shrink:
// in the real program Windows reports both.
addEventListener("pointerdown", ({ pointerType }) => {
	emit("dock-dismiss-menu");
	// A finger never leaves: it touches somewhere else.
	if (pointerType !== "mouse") emit("notch-pointer-left");
});
