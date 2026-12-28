import { version } from "../package.json";
import names from "./names.json";
import { CHROME, limitPins, page, pinFirst, set, setClock, startWith, WHATSAPP } from "./pc/host";
import { beat, playMusic, reminders, startHours } from "./hours";
import { placeWindow, touched, whenIdle } from "./stage";
import {
	between,
	minutesAt,
	posesAt,
	smooth,
	underFlower,
	wordBox,
	type Mark,
	type Room
} from "./story";
import { startHero } from "./hero";
import { text } from "./text";
import { startWindows } from "./windows";
import { landScale } from "./world/backdrop";
import { startPace } from "./world/pace";
import { placeOf, topAt, type Place } from "./world/place";
import { createWorld } from "./world/world";

const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = matchMedia("(max-width: 720px)");
const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

const followStyle = startHero(version);

// The words first: making the glass takes a moment.
await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));

// ── The world behind ──

const canvas = $<HTMLCanvasElement>("#world");
let world = createWorld(canvas, still);
const flat = () => document.documentElement.classList.add("no-world");
if (!world) flat();
const sections = [...document.querySelectorAll<HTMLElement>("[data-time]")];
const sheets = [...document.querySelectorAll<HTMLElement>(".sheet")];
const [hero, flowerSaid] = [$("#inicio"), $("#flower-said")];
canvas.addEventListener("webglcontextlost", () => {
	world = null;
	flat();
	// Nobody shows them again as they come.
	for (const sheet of sheets) sheet.style.opacity = "";
	label.hidden = true;
});
/** The page as it is laid out: without the scroll bar, whatever a pinch shows of it. */
const view = document.documentElement;
const ids = sections.map(({ id }) => id);
const hours = startHours(world);

let marks: Mark[] = [];
let rooms: Room[] = [];
let places: Place[] = [];
/** The view: its width, the height of the world and that of what is seen of it. */
let [w, h, screen] = [0, 0, 0];
/** Where the last section ends. */
let end = 0;
// Everything that the page has to be asked for, so that no frame has to.
const measure = () => {
	screen = view.clientHeight;
	[w, h] = [view.clientWidth, canvas.clientHeight || screen];
	places = sheets.map((sheet) => placeOf(sheet, scrollY));
	const last = sections[sections.length - 1];
	end = last.offsetTop + last.offsetHeight;
	rooms = sections.map((section) => ({
		w,
		h,
		free: section.querySelector<HTMLElement>(".hold > .sheet")?.offsetTop ?? h
	}));
	$("#flower-said").style.top = `${underFlower(rooms[ids.indexOf("flores")])}px`;
	marks = sections.map((section) => ({
		at: section.offsetTop + section.offsetHeight / 2,
		minutes: Number(section.dataset.time)
	}));
};
measure();

let hour = "inicio";

// ── The garden of the end ──

/** The name of each of its flowers. */
let planted: string[] = [];
let growing = false;
let grown = 0;
let grew = 0;
/** Whether it is still coming out, or going. */
let growth = false;

/** The whole catalog, drawn while the visitor is still a few hours away. */
async function growGarden() {
	if (growing || !world) return;
	growing = true;
	const { wholeGarden } = await import("./flower");
	const garden = await wholeGarden();
	world.plant(garden.plants, garden.symbols, garden.columns);
	planted = garden.names.map((id) => text.catalog[id] ?? names[id as keyof typeof names]);
	if (still) draw();
}

const label = $("#flower-label");

/** Says the name of the flower under the pointer. */
function nameFlower(free: boolean) {
	const flower = free && world ? world.under() : undefined;
	label.hidden = !flower;
	if (!flower) return;
	label.firstElementChild!.textContent = planted[flower.index];
	const x = Math.min(w - 130, Math.max(130, flower.x));
	label.style.transform = `translate(${x}px, ${flower.y - 58}px) translateX(-50%)`;
}

$("#descargar").addEventListener("click", ({ target }) => {
	const flower = target instanceof Element && !target.closest(".sheet") && world?.under();
	if (!flower) return;
	const name = planted[flower.index];
	pinFirst({ name, path: `web:${name}` }, small.matches ? 6 : 10);
});

function draw(waited = false) {
	const scroll = scrollY;
	const middle = scroll + screen / 2;
	const way = between(marks, middle);
	const minutes = minutesAt(marks, middle);
	setClock(Math.round(minutes) % 1440);
	view.classList.toggle("is-day", minutes > 419 && minutes < 1058);

	const now = ids[way.share > 0.5 ? way.to : way.from];
	if (now !== hour) {
		hour = now;
		hours.enter(hour);
	}
	// The first words leave before the flowers cross them; the name, with its flower.
	const words = 1 - smooth((scroll / screen - 0.08) / 0.34);
	hero.style.opacity = String(words);
	hero.style.pointerEvents = words < 0.3 ? "none" : "";
	const at = ids.indexOf("flores");
	const away = way.from === at ? way.share : way.to === at ? 1 - way.share : 1;
	flowerSaid.style.opacity = String(world ? 1 - smooth((away - 0.1) / 0.12) : 1);
	if (!world) return;

	const panes = places.flatMap((place, i) => {
		const { left, width, height } = place;
		const top = topAt(place, scroll);
		const bottom = top + height;
		if (bottom < -80 || top > screen + 80 || !width) return [];
		const room = Math.min(height, screen * 0.36);
		const on = Math.min(smooth((screen - top) / room), smooth(bottom / room));
		sheets[i].style.opacity = on.toFixed(3);
		return [{ rect: { left, top, width, height }, on }];
	});
	// Past the garden, the page goes on down and the world follows at half its pace: the
	// glass of the questions needs something behind it.
	const lift = Math.max(0, scroll - (end - screen)) * 0.55;
	const flowers = posesAt(ids, way, rooms);
	for (const flower of flowers) flower.y -= lift;
	const near = way.to === ids.length - 1;
	const wanted =
		near && planted.length ? (way.from === way.to ? 1 : smooth((way.share - 0.3) / 0.5)) : 0;
	// By the clock and not by the frames: a processor alone draws fewer.
	const time = performance.now();
	const step = Math.min(8, (time - grew) / 16.7);
	grew = time;
	const before = grown;
	grown = still ? wanted : grown + Math.max(-0.05 * step, Math.min(0.012 * step, wanted - grown));
	growth = grown !== before;
	if (ids.indexOf(hour) > 3) void growGarden();

	// At the start the peaks rest just under the eyes; then the mountain goes down.
	const [x, y, width] = wordBox(w, h);
	const underTheEyes = y + width * 0.226 - (h - 708 * landScale(w, h));
	const left = smooth(scroll / screen);
	world.draw(
		{
			minutes,
			tilt: underTheEyes + (h * (small.matches ? 0.02 : 0.08) - underTheEyes) * left - lift,
			// The word sets behind the hills as the day begins.
			word: [x, y + scroll * 0.95, width],
			flowers,
			beat,
			gaze: hour === "manana" || hour === "buscador" ? [w / 2, 60] : undefined,
			panes,
			behindGlass:
				(ids[way.to] === "ajustes" && way.share > 0.4) ||
				(ids[way.from] === "ajustes" && way.share < 0.6),
			grown,
			lift
		},
		waited
	);
	nameFlower(near && !over);
}

// Whether the pointer is on something of the page, and not on the garden. A finger is
// nowhere until it touches, nor when what it does is to scroll.
let over = matchMedia("(hover: none)").matches;
const follow = ({ target }: PointerEvent) => {
	over =
		target instanceof Element &&
		target.closest(".sheet, footer, iframe, .drawer, .windows > *") !== null;
};
addEventListener("pointermove", follow);
addEventListener("pointerdown", follow);
addEventListener("pointercancel", () => {
	over = true;
});

let wake = draw;
if (still) {
	const later = () => requestAnimationFrame(() => draw());
	addEventListener("scroll", later, { passive: true });
	// The garden says which flower is under the pointer.
	for (const kind of ["pointermove", "pointerdown"]) $("#descargar").addEventListener(kind, later);
	setTimeout(() => draw(), 60);
} else {
	// While the page moves, as often as the screen can; while only the world does, some 60
	// times a second, or half without a graphics card.
	wake = startPace(
		draw,
		() => beat > 0.01 || growth || !!world?.busy(),
		() => (world?.soft ? 30 : 12)
	);
}
const settle = () => {
	measure();
	wake();
};
const sizes = new ResizeObserver(settle);
for (const box of [document.body, ...sheets]) sizes.observe(box);
addEventListener("resize", settle);

// ── Bloom itself ──

const DEMO = {
	"bloom-first-run": "done",
	"bloom-app-version": version,
	"bloom-whats-new-seen": version,
	"bloom-language": text.lang,
	"bloom-time-format-24h": text.clock24,
	"bloom-dock-icon-style": "bloom",
	"bloom-dock-mode": "fixed",
	"bloom-dock-lens": "true",
	"bloom-dock-badges": "true",
	"bloom-dock-folder-stack": "true",
	"bloom-dock-extras-position": "right",
	"bloom-dock-extras-drives": "false",
	"bloom-search-enabled": "true",
	"bloom-reminders-enabled": "true",
	"bloom-reminders": reminders(Date.now()),
	"bloom-day-greeting": "false",
	"bloom-notch-weather-enabled": "true",
	"bloom-notch-notes-enabled": "true",
	"bloom-lyrics-enabled": "true",
	"bloom-calendar-monday-first": text.mondayFirst,
	"bloom-weather-city": text.city
};

page.brightness = (percent) => {
	$("#dim").style.opacity = String((1 - percent / 100) * 0.82);
};
page.open = (url) => void open(url, "_blank", "noopener");
page.settings = () => $("#ajustes").scrollIntoView({ behavior: still ? "auto" : "smooth" });

async function startBloom() {
	// Always the same at the start, whatever was changed on another visit.
	for (const key of Object.keys(localStorage))
		if (key.startsWith("bloom-") || key === "day-greeted") localStorage.removeItem(key);
	for (const [key, value] of Object.entries(DEMO)) localStorage.setItem(key, value);
	if (small.matches) limitPins(6);
	startWith([
		[WHATSAPP, "(2) WhatsApp"],
		[CHROME, "Bloom Plus"]
	]);
	// The buttons of the hero follow the Dock, and the Settings beside it.
	followStyle();
	startWindows({
		downloadUrl: $<HTMLAnchorElement>(".download").href,
		releaseUrl: $<HTMLAnchorElement>("#release").href,
		version,
		music: (start) => void playMusic(start)
	});
	// One and then the other, when the page has a moment, or at once if the visitor does
	// something: the hours move them.
	await whenIdle();
	const dock = placeWindow("dock", document.body);
	await Promise.race([dock, touched]);
	await whenIdle();
	await Promise.all([dock, placeWindow("main", document.body)]);
	$(".is-dock").addEventListener("pointerenter", () => $("#try").classList.add("is-done"), {
		once: true
	});
	// The Settings are heavy: they come when the visitor is on the way there.
	const near = new IntersectionObserver(
		([entry]) => {
			if (!entry.isIntersecting) return;
			near.disconnect();
			void placeWindow("settings", $("#settings-window"));
		},
		{ rootMargin: "150% 0px" }
	);
	// Where there is no room for them they are not shown, and never come.
	near.observe($("#settings-window"));
}
void startBloom();
if (import.meta.env.DEV) Object.assign(window, { page, set, world });
