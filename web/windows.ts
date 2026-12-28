// The small windows of the page's desktop: what opens when the visitor uses the real
// Dock or the real search, in the place of the programs of a real computer.
import { PETALS } from "../src/bloomIcons/petals";
import {
	CHROME,
	CODE,
	EXPLORER,
	NOTEPAD,
	SPOTIFY,
	WHATSAPP,
	closeWindow,
	minimizeWindow,
	page,
	showWindow,
	type PretendWindow
} from "./pc/host";
import "./windows.css";

interface Actions {
	downloadUrl: string;
	releaseUrl: string;
	version: string;
	/** Plays the song; `start` never pauses it. */
	music: (start?: boolean) => void;
}

interface Content {
	kind: string;
	/** The title of the window, when it is not the name of the program. */
	title?: string;
	html: string;
	/** What its button does. */
	press?: (button: HTMLButtonElement) => void;
}

interface Pane {
	element: HTMLElement;
	path: string;
	/** From its icon in the Dock to its place; backwards, it minimises. */
	motion: Animation;
	/** Where the page was when it opened. */
	scroll: number;
	/** What had the focus then, to give it back. */
	before: Element | null;
}

const still = matchMedia("(prefers-reduced-motion: reduce)");
const small = matchMedia("(max-width: 720px)");

// The room between the Island and the Dock.
const [ABOVE, BELOW, SIDE] = [48, 84, 8];
const STEP = 40;
const REPOSITORY = "https://github.com/Albeiro999/bloom-es/tree/plus";

// ── What is inside ──

const line = (path: string) =>
	`<svg class="line" viewBox="0 0 16 16" aria-hidden="true"><path d="${path}"/></svg>`;
const picture = (shapes: string) =>
	`<svg class="picture" viewBox="0 0 32 32" aria-hidden="true">${shapes}</svg>`;

const LOCK = line("M4 7.5h8v5.5H4zM5.8 7.5V5.2a2.2 2.2 0 0 1 4.4 0v2.3");
const DOWNLOAD = line("M8 2.5v7.8M4.6 7.1 8 10.5l3.4-3.4M3 13.5h10");
const ELSEWHERE = line("M5 11l6-6M6 5h5v5").replace(
	'aria-hidden="true"',
	'role="img" aria-label="Se abre en otra pestaña"'
);

const BOX = picture(
	'<path fill="#ffc795" d="M16 2.5 28.5 9 16 15.5 3.5 9z"/><path fill="#e8557f" d="M3.5 9 16 15.5v14L3.5 23z"/><path fill="#7d6bff" d="M28.5 9 16 15.5v14L28.5 23z"/>'
);
const SHEET = picture(
	'<path fill="#fff" d="M8 3h11l7 7v17a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path fill="#c3c9ee" d="M19 3v5a2 2 0 0 0 2 2h5z"/><path stroke="#7a80b8" stroke-width="2" stroke-linecap="round" d="M11 16h10M11 20h10M11 24h6"/>'
);
const folder = (mark: string) =>
	picture(
		`<path fill="#e59a35" d="M3 8a2 2 0 0 1 2-2h7l3 3h12a2 2 0 0 1 2 2v13H3z"/><path fill="#ffca61" d="M3 13h26v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>${mark}`
	);
const CODE_FOLDER = folder(
	'<path fill="none" stroke="#8d5b10" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M13 17l-3 3 3 3M19 17l3 3-3 3"/>'
);
const FLOWER_FOLDER = folder(
	`<path fill="#8d5b10" transform="translate(10 14) scale(0.12)" d="${PETALS.five.path}"/><circle fill="#ffca61" cx="16" cy="20" r="1.7"/>`
);

const file = (icon: string, name: string, detail: string, href: string, end = ELSEWHERE) =>
	`<li><a href="${href}" ${end === DOWNLOAD ? "download" : 'target="_blank"'}>${icon}<span><b>${name}</b><small>${detail}</small></span>${end}</a></li>`;

const TO_TRY = `Cosas para probar en esta página:

- Pasá el mouse por el Dock
- Hacé clic derecho en una flor
- Arrastrá un ícono para moverlo
- Abrí la Isla y cambiá de panel con la rueda
- Vaciá la papelera
- Escribí tu nombre en "9:10"
- Bajá el brillo desde la Isla

Andá borrando lo que ya probaste.`;

/** What gives each petal its roundness, in src/bloomIcons/petals.ts. */
const HEART = `const radii = Array.from({ length: count }, (_, i) => {
	const wave = Math.cos((petals * Math.PI * i) / count) ** 2;
	const petal = (Math.sqrt(wave * (1 - softness) + softness) - lowest) / (1 - lowest);
	return 1 - depth + depth * petal;
});`
	.split("\n")
	.map((row) => {
		const inked = row
			.trim()
			.replace(/\b\d+\b/g, "<i>$&</i>")
			.replace(/^(const|return)\b/, "<b>$&</b>");
		return `<span style="--tabs:${row.lastIndexOf("\t") + 1}">${inked}</span>`;
	})
	.join("");
const SILHOUETTES = Object.values(PETALS)
	.map(({ path }, i) => `<svg viewBox="0 0 100 100" style="--i:${i}"><path d="${path}"/></svg>`)
	.join("");

async function copyAddress(button: HTMLButtonElement) {
	button.textContent = await navigator.clipboard
		.writeText(location.origin + location.pathname)
		.then(
			() => "Copiado",
			() => "No se pudo copiar"
		);
	setTimeout(() => (button.textContent = "Copiar el enlace"), 2400);
}

const contents = ({
	downloadUrl,
	releaseUrl,
	version,
	music
}: Actions): Record<string, Content> => ({
	[EXPLORER.path]: {
		kind: "files",
		title: "Descargas",
		html: `<ul>${[
			file(BOX, `Bloom-Plus_${version}_x64-setup.exe`, "Instalador, 16 MB", downloadUrl, DOWNLOAD),
			file(SHEET, `Novedades de la ${version}`, "Lo que trae esta versión", releaseUrl),
			file(CODE_FOLDER, "Código de Bloom Plus", "Abierto, en GitHub", REPOSITORY),
			file(
				FLOWER_FOLDER,
				"Bloom original",
				"El proyecto del que nació, en inglés",
				"https://github.com/little-systems/bloom"
			)
		].join("")}</ul>`
	},
	[NOTEPAD.path]: {
		kind: "notes",
		title: "cosas-para-probar.txt",
		html: `<textarea rows="11" spellcheck="false" aria-label="Texto del archivo">${TO_TRY}</textarea>`
	},
	[WHATSAPP.path]: {
		kind: "chat",
		html: `<p>¿Qué es esa barra con flores?</p><p class="is-own">Bloom Plus. Se prueba en una página, sin instalar nada.</p><p>Pasame el enlace.</p><button type="button" aria-live="polite">Copiar el enlace</button>`,
		press: copyAddress
	},
	[CHROME.path]: {
		kind: "browser",
		title: "Bloom Plus",
		html: `<p class="address">${LOCK}<span>${location.host}${location.pathname}</span></p><p><b>Ya estás acá.</b> Bloom Plus corre adentro de esta página, sin instalar nada.</p>`
	},
	[SPOTIFY.path]: {
		kind: "music",
		html: `<p>Suena en la Isla, arriba.</p><button type="button" class="play">Dale play</button>`,
		press: () => music()
	},
	[CODE.path]: {
		kind: "code",
		title: "petals.ts",
		html: `<pre><code>${HEART}</code></pre><div class="petals" aria-hidden="true">${SILHOUETTES}</div><p>Así nace cada flor. <a href="${REPOSITORY}" target="_blank">Ver el código en GitHub${ELSEWHERE}</a></p>`
	}
});

const OTHER: Content = {
	kind: "other",
	html: `<img alt="" /><p>En tu PC, acá se abre <b></b>.</p>`
};

// ── The desktop ──

const layer = document.createElement("div");
layer.className = "windows";
const panes = new Map<number, Pane>();
/** The open ones, as the host tells them: the last is in front. */
let list: readonly PretendWindow[] = [];

/** Puts it there, or as close as the room between the Island and the Dock allows. */
function place(element: HTMLElement, x: number, y: number) {
	const right = layer.clientWidth - SIDE - element.offsetWidth;
	const bottom = layer.clientHeight - BELOW - element.offsetHeight;
	element.style.setProperty("--x", `${Math.max(SIDE, Math.min(x, right))}px`);
	element.style.setProperty("--y", `${Math.max(ABOVE, Math.min(y, bottom))}px`);
}

/** A step lower and to the right each time, until the flower of every other window is in sight. */
function cascade(element: HTMLElement) {
	const { offsetWidth: width, offsetHeight: height } = element;
	const { clientWidth, clientHeight } = layer;
	const across = Math.max(1, clientWidth - 2 * SIDE - width);
	const down = Math.max(1, clientHeight - ABOVE - BELOW - height);
	const others = [...panes.values()].filter((pane) => !pane.element.inert);
	for (let n = 0; n < 60; n++) {
		const x = SIDE + ((clientWidth * 0.5 + n * STEP) % across);
		const y = ABOVE + ((clientHeight * 0.06 + n * STEP) % down);
		place(element, x, y);
		const hides = others.some(
			({ element: { offsetLeft: left, offsetTop: top } }) =>
				x < left + STEP && x + width > left && y < top + STEP && y + height > top
		);
		if (!hides) return;
	}
}

function drag({ currentTarget, target, button, pointerId, clientX, clientY }: PointerEvent) {
	if (button || (target as Element).closest("button")) return;
	const bar = currentTarget as HTMLElement;
	const element = bar.parentElement!;
	const [x, y] = [element.offsetLeft - clientX, element.offsetTop - clientY];
	const move = (event: PointerEvent) => place(element, event.clientX + x, event.clientY + y);
	bar.setPointerCapture(pointerId);
	bar.addEventListener("pointermove", move);
	bar.addEventListener("lostpointercapture", () => bar.removeEventListener("pointermove", move), {
		once: true
	});
}

function create({ hwnd, program, title }: PretendWindow, content: Content): Pane {
	const element = document.createElement("div");
	const name = title === program.name ? (content.title ?? title) : title;
	Object.assign(element, {
		className: `window pane is-${content.kind}`,
		role: "dialog",
		ariaLabel: name,
		tabIndex: -1,
		inert: true
	});
	element.innerHTML = `<div class="window-bar"><img alt="" /><span></span><button type="button" aria-label="Minimizar">${line("M3.5 8h9")}</button><button type="button" aria-label="Cerrar">${line("M4 4l8 8M12 4l-8 8")}</button></div><div class="window-body">${content.html}</div>`;
	element.querySelector(".window-bar span")!.textContent = name;
	if (content === OTHER) element.querySelector("b")!.textContent = program.name;
	void import("./flower").then(({ flower }) => {
		for (const image of element.querySelectorAll("img")) image.src = flower(program.name);
	});

	const [minimize, close, action] = element.querySelectorAll("button");
	minimize.addEventListener("click", () => minimizeWindow(hwnd));
	close.addEventListener("click", () => closeWindow(hwnd));
	action?.addEventListener("click", () => content.press!(action));
	element.querySelector<HTMLElement>(".window-bar")!.addEventListener("pointerdown", drag);
	// When the window moves, a link can end up under the press, and the browser would drag it.
	element.addEventListener("dragstart", (event) => event.preventDefault());
	element.addEventListener("keydown", ({ key }) => key === "Escape" && closeWindow(hwnd));
	for (const press of ["pointerdown", "focusin"])
		element.addEventListener(press, () => {
			if (list.at(-1)?.hwnd !== hwnd) showWindow(hwnd);
		});

	const motion = element.animate(
		{ transform: ["scale(0.5)", "none"], opacity: [0, 1] },
		{ duration: 260, easing: "cubic-bezier(0.3, 0.7, 0.2, 1)", fill: "backwards" }
	);
	motion.addEventListener("finish", () => {
		element.hidden = motion.playbackRate < 0;
	});
	layer.append(element);
	const pane = { element, path: program.path, motion, scroll: 0, before: null };
	panes.set(hwnd, pane);
	cascade(element);
	return pane;
}

/** Out of reach from now on, though it is still leaving the screen. */
function release({ element, before }: Pane) {
	if (element.contains(document.activeElement))
		(before as HTMLElement | null)?.focus({ preventScroll: true });
	element.inert = true;
}

function show(pane: Pane) {
	const { element } = pane;
	element.hidden = false;
	place(element, element.offsetLeft, element.offsetTop);
	pane.before = document.activeElement;
	element.inert = false;
	// Whoever is using the Dock or the Island keeps typing there.
	if (!(pane.before instanceof HTMLIFrameElement)) element.focus({ preventScroll: true });
}

/** Comes out of its icon in the Dock, or goes back into it a little faster. */
function play({ element, path, motion }: Pane, rate: 1 | -1.3) {
	const dock = document.querySelector<HTMLIFrameElement>(".is-dock")?.contentDocument;
	const key = CSS.escape(path.toLowerCase().replaceAll("\\", "/"));
	const icon = dock?.querySelector(`[data-dock-key^=${key}]`)?.getBoundingClientRect();
	const x = icon ? icon.left + icon.width / 2 : layer.clientWidth / 2;
	element.style.transformOrigin = `${x - element.offsetLeft}px ${layer.clientHeight - BELOW / 2 - element.offsetTop}px`;
	motion.playbackRate = rate;
	motion.play();
	if (still.matches) motion.finish();
}

function close(hwnd: number, pane: Pane) {
	const { element } = pane;
	panes.delete(hwnd);
	release(pane);
	element.style.transformOrigin = "";
	const leaving = element.animate(
		{ transform: "scale(0.94)", opacity: 0 },
		{ duration: 160, easing: "ease-in", fill: "forwards" }
	);
	leaving.addEventListener("finish", () => element.remove());
	if (still.matches) leaving.finish();
}

/** One at a time where there is no room for more. */
function tidy() {
	const [behind, front] = list.filter(({ minimized }) => !minimized);
	// It comes back here, until only the front one is left.
	if (small.matches && front) minimizeWindow(behind.hwnd);
}

export function startWindows(actions: Actions): void {
	const known = contents(actions);
	document.body.append(layer);

	page.windows = (windows, opened) => {
		list = windows;
		for (const [hwnd, pane] of panes)
			if (!list.some((item) => item.hwnd === hwnd)) close(hwnd, pane);
		for (const [order, item] of windows.entries()) {
			const isNew = !panes.has(item.hwnd);
			if (isNew && item.minimized) continue;
			const pane = panes.get(item.hwnd) ?? create(item, known[item.program.path] ?? OTHER);
			pane.element.style.zIndex = String(order);
			if (item === opened) pane.scroll = scrollY;
			if (pane.element.inert === item.minimized) continue;
			if (item.minimized) release(pane);
			else show(pane);
			play(pane, item.minimized ? -1.3 : 1);
			if (isNew && item.program.path === SPOTIFY.path) actions.music(true);
		}
		tidy();
	};

	addEventListener("resize", () => {
		for (const { element } of panes.values())
			if (!element.inert) place(element, element.offsetLeft, element.offsetTop);
		tidy();
	});
	addEventListener(
		"scroll",
		() => {
			for (const [hwnd, { element, scroll }] of panes)
				if (!element.inert && Math.abs(scrollY - scroll) > innerHeight * 0.6) minimizeWindow(hwnd);
		},
		{ passive: true }
	);
}
