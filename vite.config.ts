import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import svgr from "vite-plugin-svgr";

// @ts-expect-error process is a nodejs global
const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(async () => ({
	plugins: [react(), svgr()],

	// Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
	//
	// 1. prevent Vite from obscuring rust errors
	clearScreen: false,
	// 2. tauri expects a fixed port, fail if that port is not available
	server: {
		port: 1420,
		strictPort: true,
		host: host || false,
		hmr: host
			? {
					protocol: "ws",
					host,
					port: 1421
				}
			: undefined,
		watch: {
			// 3. tell Vite to ignore watching `src-tauri`
			ignored: ["**/src-tauri/**"]
		}
	},

	// Multiple HTML entry points
	build: {
		rollupOptions: {
			output: {
				// What every window shares goes apart from what only some of them use: the
				// overlay, which is always running, reads neither the animations nor the rest.
				manualChunks(id) {
					if (/preload-helper|commonjsHelpers/.test(id)) return "react";
					const [, name] =
						/node_modules[\\/](?:\.bun[\\/][^\\/]+[\\/]node_modules[\\/])?((?:@[^\\/]+[\\/])?[^\\/]+)/.exec(
							id
						) ?? [];
					if (!name) return;
					if (/^(react|react-dom|scheduler)$/.test(name)) return "react";
					if (/^(framer-motion|motion-dom|motion-utils)$/.test(name)) return "motion";
					if (
						/^(i18next|react-i18next|html-parse-stringify|void-elements|use-sync-external-store)$/.test(
							name
						)
					)
						return "i18n";
					if (/^@dnd-kit/.test(name)) return "dnd";
				}
			},
			input: {
				main: "index.html",
				overlay: "overlay.html",
				settings: "settings.html",
				dock: "dock.html",
				widgets: "widgets.html"
			}
		}
	}
}));
