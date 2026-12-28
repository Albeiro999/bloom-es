// What the first screen and the download buttons do: the language, the three styles of
// the Dock, the things to copy and the help that opens when a download starts.
import { parseIconStyle } from "../src/dockIconStyle";
import { page, set } from "./pc/host";
import { text } from "./text";

/** Set when the installer is signed: Windows stops warning, and the guide goes. */
const SIGNED = false;

const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

/** The SHA-256 of the installer, as GitHub has it now, or null. */
async function installerHash(version: string): Promise<string | null> {
	const answer = await fetch(
		`https://api.github.com/repos/Albeiro999/bloom-es/releases/tags/v${version}`
	);
	if (!answer.ok) return null;
	const { assets } = (await answer.json()) as { assets: { name: string; digest?: string }[] };
	const installer = assets.find(({ name }) => name === `Bloom-Plus_${version}_x64-setup.exe`);
	return /^sha256:([0-9a-f]{64})$/.exec(installer?.digest ?? "")?.[1] ?? null;
}

async function copy(button: HTMLElement, value: string) {
	const done = await navigator.clipboard.writeText(value).then(
		() => true,
		() => false
	);
	const said = done ? text.copied : text.copyFailed;
	$("#said").textContent = said;
	const label = button.querySelector("span") ?? button;
	const before = label.dataset.label ?? (label.dataset.label = label.textContent!);
	label.textContent = said;
	setTimeout(() => {
		label.textContent = before;
		$("#said").textContent = "";
	}, 2400);
}

function startDrawer(version: string) {
	const drawer = $("#drawer");
	const wait = drawer.querySelector<HTMLElement>(".wait")!;
	const hash = drawer.querySelector<HTMLElement>(".hash")!;
	let asked: Promise<void> | undefined;
	if (SIGNED) drawer.querySelector(".guide")!.remove();

	const ask = async () => {
		wait.textContent = text.shaLoading;
		const sha = await installerHash(version).catch(() => null);
		wait.textContent = "";
		// Without it, the link to the release stays; the next download asks again.
		if (!sha) return void (asked = undefined);
		hash.querySelector("code")!.textContent = sha;
		hash.querySelector<HTMLElement>("[data-copy]")!.dataset.copy = sha;
		hash.querySelector("a")!.href = `https://www.virustotal.com/gui/file/${sha}`;
		hash.hidden = false;
	};
	// Not a dialog: the download goes on and the page stays in reach.
	for (const link of document.querySelectorAll("[data-download]"))
		link.addEventListener("click", () => {
			drawer.hidden = false;
			asked ??= ask();
		});
	const close = () => (drawer.hidden = true);
	drawer.querySelector("[data-close]")!.addEventListener("click", close);
	addEventListener("keydown", ({ key }) => key === "Escape" && close());
}

/** Returns what makes the style buttons follow the Dock, once the demo has started. */
export function startHero(version: string): () => void {
	// Bloom Plus is for Windows: elsewhere, the thing to do is to take the link along.
	const elsewhere = !/Windows/.test(navigator.userAgent);
	if (elsewhere) {
		document.documentElement.classList.add("not-pc");
		const card = $(".send").cloneNode(true) as HTMLElement;
		$("#descargar .sheet h2").after(card);
	}

	for (const link of document.querySelectorAll<HTMLAnchorElement>(".languages a"))
		link.addEventListener("click", () => localStorage.setItem("web-language", link.lang));

	const address = location.origin + location.pathname;
	for (const button of document.querySelectorAll<HTMLElement>("[data-share]")) {
		button.hidden = !navigator.share;
		button.addEventListener(
			"click",
			() => void navigator.share({ title: "Bloom Plus", url: address }).catch(() => {})
		);
	}
	for (const button of document.querySelectorAll<HTMLElement>("[data-copy-link]"))
		button.addEventListener("click", () => void copy(button, address));
	for (const button of document.querySelectorAll<HTMLElement>("[data-copy]"))
		button.addEventListener("click", () => void copy(button, button.dataset.copy!));

	// A closed question does not open by being linked to.
	$('a[href="#barra"]').addEventListener("click", () => $<HTMLDetailsElement>("#barra").open = true);

	startDrawer(version);

	const styles = [...document.querySelectorAll<HTMLButtonElement>("[data-style]")];
	const mark = (value: string | null) => {
		const now = parseIconStyle(value);
		for (const button of styles)
			button.setAttribute("aria-pressed", String(button.dataset.style === now));
	};
	for (const button of styles)
		button.addEventListener("click", () => set("bloom-dock-icon-style", button.dataset.style!));
	return () => {
		const before = page.setting;
		page.setting = (key, value) => {
			before(key, value);
			if (key === "bloom-dock-icon-style") mark(value);
		};
	};
}
