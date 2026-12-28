import { invoke } from "@tauri-apps/api/core";
import { useEffect, useReducer } from "react";
import type { Flowers } from "../bloomIcons/flowers";
import { bloomLook } from "../bloomIcons/match";
import { BloomBadge } from "../components/BloomBadge";
import type { AppInfo } from "../dockApps";
import type { BloomIconTone, DockIconStyle } from "../dockIconStyle";

/** How the Dock shows its icons, so a program looks the same in both. */
export interface IconLook {
	style: DockIconStyle;
	tone: BloomIconTone;
	/** Icons chosen by hand, by path or "path:name". */
	custom: Record<string, string>;
	flowers: Flowers;
}

const ICONS_KEPT = 80;
const icons = new Map<string, string>();
const asked = new Map<string, Promise<void>>();

const keyOf = (app: AppInfo) => `${app.path}\n${app.name}`;

function askIcon(app: AppInfo): Promise<void> {
	const key = keyOf(app);
	let pending = asked.get(key);
	if (!pending) {
		pending = invoke<string | null>("get_app_icon", { path: app.path, name: app.name, large: true })
			.then((icon) => {
				if (!icon) return;
				icons.set(key, icon);
				if (icons.size > ICONS_KEPT) icons.delete(icons.keys().next().value!);
			})
			.catch((e) => console.error(`No icon for ${app.name}:`, e))
			.finally(() => asked.delete(key));
		asked.set(key, pending);
	}
	return pending;
}

const isBloom = (path: string) => /(?:^|[\\/])bloom\.exe$|^com\.sehaz\.bloom$/i.test(path);

export function ProgramIcon({ app, look }: { app: AppInfo; look: IconLook }) {
	const [, redraw] = useReducer((n: number) => n + 1, 0);
	const key = keyOf(app);
	const own =
		look.custom[app.path] ??
		look.custom[`${app.path}:${app.name.toLowerCase()}`] ??
		(isBloom(app.path) ? "/bloom.png" : undefined) ??
		// It has a flower of its own.
		(app.path === "bloom-settings" && look.style !== "bloom"
			? "/bloom-settings-sliders.png"
			: undefined);
	const flower =
		look.style === "bloom" && !own
			? bloomLook(app.name, app.executable ?? app.path, look.flowers)
			: null;
	const wanted = !own && !flower?.app;
	useEffect(() => {
		if (!wanted || icons.has(key)) return;
		let current = true;
		void askIcon(app).then(() => current && redraw());
		return () => {
			current = false;
		};
	}, [key, wanted]);

	const icon = own ?? icons.get(key) ?? app.icon;
	if (flower) return <BloomBadge look={flower} icon={icon} tone={look.tone} />;
	if (!icon) return <span className="launcher-icon-wait" />;
	return (
		<img
			src={icon}
			alt=""
			draggable={false}
			className={look.style === "mono" && !own ? "is-mono" : undefined}
		/>
	);
}
