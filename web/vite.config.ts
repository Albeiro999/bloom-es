import { readFileSync } from "node:fs";
import path from "node:path";
import { defineConfig, runnerImport } from "vite";
import react from "@vitejs/plugin-react";
import svgr from "vite-plugin-svgr";
import { version } from "../package.json";
import { render } from "./render";
import { en } from "./text/en";
import { es } from "./text/es";

const root = import.meta.dirname;

// Set to "no" for a release without that way of installing.
const offer = {
	winget: process.env.BLOOM_WINGET !== "no",
	portable: process.env.BLOOM_PORTABLE !== "no"
};
// Before the page is drawn, and only the Spanish one: it sends to English whoever does not
// read Spanish. Robots stay, or Google would lose the Spanish page.
const toEnglish = `try {
	const chosen = localStorage.getItem("web-language");
	const reads = chosen || (navigator.language.startsWith("es") ? "es" : "en");
	if (reads === "en" && !/bot|crawl|spider|slurp|preview/i.test(navigator.userAgent))
		location.replace("en/" + location.search + location.hash);
} catch {}`;

/** For search engines: only what is true, with no ratings. */
const software = (words: typeof es) => ({
	"@context": "https://schema.org",
	"@type": "SoftwareApplication",
	name: "Bloom Plus",
	description: words.description,
	url: words.url,
	inLanguage: words.lang,
	applicationCategory: "UtilitiesApplication",
	operatingSystem: "Windows 10, Windows 11",
	softwareVersion: version,
	license: "https://github.com/Albeiro999/bloom-es/blob/plus/LICENSE",
	downloadUrl: `https://github.com/Albeiro999/bloom-es/releases/download/v${version}/Bloom-Plus_${version}_x64-setup.exe`,
	offers: { "@type": "Offer", price: 0, priceCurrency: "USD" }
});

// The site of Bloom Plus. Its Island, Dock and Settings are the program's own
// code, from ../src, so they are always the ones of this version.
export default defineConfig({
	root,
	// GitHub Pages serves it from a folder.
	base: "./",
	clearScreen: false,
	define: { __BLOOM_VERSION__: JSON.stringify(version) },
	plugins: [
		react(),
		svgr(),
		{
			// The catalog of flowers is drawn here, once, and the page gets only the result.
			name: "bloom-flowers",
			enforce: "pre",
			async load(id) {
				if (!/[\\/]web[\\/]flower\.build\.tsx$/.test(id)) return;
				const { module, dependencies } = await runnerImport<object>(id, { configFile: false });
				for (const file of dependencies) this.addWatchFile(path.resolve(file));
				return Object.entries(module)
					.map(([name, value]) => `export const ${name} = ${JSON.stringify(value)};`)
					.join("\n");
			}
		},
		{
			// The program finds its pictures at the root; here they are beside the pages.
			name: "bloom-pictures",
			enforce: "pre",
			transform: (code, id) =>
				/[\\/]src[\\/].*\.tsx$/.test(id)
					? code.replace(/"\/((?:bloom[\w-]*|windows-11)\.png|agents\/[\w-]+\.svg)"/g, '"../$1"')
					: undefined
		},
		{
			// One template and two languages: index.html, and en/index.html filled with it.
			name: "bloom-languages",
			transformIndexHtml: {
				order: "pre",
				handler(html, { filename }) {
					const page = path.relative(root, filename).replaceAll("\\", "/");
					if (page !== "index.html" && page !== "en/index.html") return;
					const words = page === "index.html" ? es : en;
					const template =
						words === es ? html : readFileSync(path.join(root, "index.html"), "utf8");
					return {
						html: render(template, words, offer),
						tags: [
							...(words === es
								? [{ tag: "script", injectTo: "head" as const, children: toEnglish }]
								: []),
							{
								tag: "script",
								attrs: { type: "application/ld+json" },
								injectTo: "head" as const,
								children: JSON.stringify(software(words))
							}
						]
					};
				}
			}
		},
		{
			name: "bloom-version",
			transformIndexHtml: (html) => ({
				html: html.replaceAll("%VERSION%", version),
				// A page that the browser kept from before an update asks for files that are gone:
				// it asks for itself again, once a minute at most.
				tags: [
					{
						tag: "script",
						injectTo: "head-prepend",
						children: `addEventListener("error", ({ target }) => {
	const key = "renewed" + location.pathname;
	if (!/^(SCRIPT|LINK)$/.test(target.tagName) || Date.now() - (sessionStorage[key] || 0) < 6e4) return;
	sessionStorage[key] = Date.now();
	location.reload();
}, true);`
					}
				]
			})
		}
	],
	server: { port: 1440, strictPort: true, fs: { allow: [path.dirname(root)] } },
	build: {
		outDir: "../dist-web",
		emptyOutDir: true,
		chunkSizeWarningLimit: 800,
		rollupOptions: {
			input: ["index.html", "en/index.html", "pc/isla.html", "pc/dock.html", "pc/ajustes.html"].map(
				(page) => path.join(root, page)
			)
		}
	}
});
