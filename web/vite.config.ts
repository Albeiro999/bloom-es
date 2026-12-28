import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import svgr from "vite-plugin-svgr";
import { version } from "../package.json";

const root = import.meta.dirname;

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
			// The program finds its pictures at the root; here they are beside the pages.
			name: "bloom-pictures",
			enforce: "pre",
			transform: (code, id) =>
				/[\\/]src[\\/].*\.tsx$/.test(id)
					? code.replace(/"\/((?:bloom[\w-]*|windows-11)\.png|agents\/[\w-]+\.svg)"/g, '"../$1"')
					: undefined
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
			input: ["index.html", "pc/isla.html", "pc/dock.html", "pc/ajustes.html"].map((page) =>
				path.join(root, page)
			)
		}
	}
});
