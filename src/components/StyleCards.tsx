import { useEffect, useState, type CSSProperties } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, Folder, Globe, Grid2x2, Image, Mail, Music } from "lucide-react";
import { bloomLook } from "../bloomIcons/match";
import type { AppInfo } from "../dockApps";
import { t } from "../i18n";
import { RECIPES, type Recipe } from "../onboardingState";
import { BloomBadge } from "./BloomBadge";

const NAMES = Object.keys(RECIPES) as Recipe[];

type SceneApp = Pick<AppInfo, "name" | "path" | "executable" | "icon">;

/** Programs every PC has, for a Dock that is still empty. */
const FALLBACK = [
	{ name: "File Explorer", exe: "explorer.exe", Icon: Folder, color: "#f5b83d" },
	{ name: "Microsoft Edge", exe: "msedge.exe", Icon: Globe, color: "#2a9df4" },
	{ name: "Outlook", exe: "olk.exe", Icon: Mail, color: "#2f6fe4" },
	{ name: "Spotify", exe: "spotify.exe", Icon: Music, color: "#2dbd63" },
	{ name: "Photos", exe: "photos.exe", Icon: Image, color: "#a567e8" }
];

/** A small desktop with the user's own programs, as each recipe leaves it. */
function Scene({ recipe, apps }: { recipe: Recipe; apps: SceneApp[] }) {
	const flowers = recipe === "aesthetic";
	const metrics = recipe === "dev" || recipe === "gamer";
	return (
		<span className={`style-scene is-${recipe}`} aria-hidden="true">
			<span className="style-island">
				{metrics && <small>CPU 12</small>}
				{new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
				{metrics && <small>RAM 48</small>}
			</span>
			<span className="style-dock">
				{recipe === "win11" && (
					<span className="style-start">
						<Grid2x2 size={13} strokeWidth={2.6} />
					</span>
				)}
				{apps.length
					? apps.map((app, i) => (
							<span key={app.path} style={{ "--i": i } as CSSProperties}>
								{flowers ? (
									<BloomBadge
										look={bloomLook(app.name, app.executable ?? app.path)}
										icon={app.icon}
									/>
								) : (
									<img src={app.icon!} alt="" draggable={false} />
								)}
							</span>
						))
					: FALLBACK.map(({ name, exe, Icon, color }, i) => (
							<span key={exe} style={{ "--i": i, "--tile": color } as CSSProperties}>
								{flowers ? (
									<BloomBadge look={bloomLook(name, exe)} />
								) : (
									<span className="style-tile">
										<Icon size={11} strokeWidth={2.4} />
									</span>
								)}
							</span>
						))}
			</span>
		</span>
	);
}

/** The looks to start from. Picking one changes the real Dock and Island at once. */
export function StyleCards({
	picked,
	onPick
}: {
	picked: Recipe | null;
	onPick: (recipe: Recipe) => void;
}) {
	const [apps, setApps] = useState<SceneApp[]>([]);
	useEffect(() => {
		let gone = false;
		void (async () => {
			const pinned = await invoke<AppInfo[]>("load_pinned_apps").catch(() => []);
			const shown = await Promise.all(
				pinned.slice(0, 5).map(async (app) => ({
					...app,
					icon:
						app.icon ||
						(await invoke<string | null>("get_app_icon", { path: app.path }).catch(() => null))
				}))
			);
			if (!gone) setApps(shown.filter((app) => app.icon));
		})();
		return () => {
			gone = true;
		};
	}, []);

	return (
		<div className="onboarding-styles" role="radiogroup" aria-labelledby="onboarding-title">
			{NAMES.map((recipe) => (
				<label key={recipe} className="onboarding-style">
					<input
						type="radio"
						name="bloom-style"
						checked={recipe === picked}
						onChange={() => onPick(recipe)}
					/>
					<Scene recipe={recipe} apps={apps} />
					<b>{t(`onboarding.style.${recipe}`)}</b>
					<small>{t(`onboarding.style.${recipe}Text`)}</small>
					<span className="onboarding-style-check" aria-hidden="true">
						<Check size={11} strokeWidth={3.4} />
					</span>
				</label>
			))}
		</div>
	);
}
