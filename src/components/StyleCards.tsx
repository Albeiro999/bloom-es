import { useEffect, useState, type CSSProperties } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Bell, Check, ClipboardList, CloudSun, Search, StickyNote } from "lucide-react";
import { bloomLook } from "../bloomIcons/match";
import type { AppInfo } from "../dockApps";
import { t } from "../i18n";
import { ONBOARDING_STYLES, type OnboardingStyle } from "../onboardingState";
import { BloomBadge } from "./BloomBadge";

const STYLES = Object.keys(ONBOARDING_STYLES) as OnboardingStyle[];
const EXTRAS = [StickyNote, ClipboardList, Bell, CloudSun];

/** A small desktop with the user's own programs, as each style leaves it. */
function Scene({ style, apps }: { style: OnboardingStyle; apps: AppInfo[] }) {
	return (
		<span className={`style-scene is-${style}`} aria-hidden="true">
			<span className="style-island">
				{style === "full" ? (
					<>
						<span className="style-search">
							<Search size={9} strokeWidth={2.6} />
						</span>
						{EXTRAS.map((Icon, i) => (
							<Icon key={i} size={11} strokeWidth={2.2} />
						))}
					</>
				) : (
					new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
				)}
			</span>
			<span className="style-dock">
				{apps.map((app, i) => (
					<span key={app.path} style={{ "--i": i } as CSSProperties}>
						{style === "colorful" ? (
							<BloomBadge look={bloomLook(app.name, app.executable ?? app.path)} icon={app.icon} />
						) : (
							app.icon && <img src={app.icon} alt="" draggable={false} />
						)}
					</span>
				))}
			</span>
		</span>
	);
}

/** The three looks to start from. Picking one changes the real Dock and Island at once. */
export function StyleCards({
	picked,
	onPick
}: {
	picked: OnboardingStyle | null;
	onPick: (style: OnboardingStyle) => void;
}) {
	const [apps, setApps] = useState<AppInfo[]>([]);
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
			{STYLES.map((style) => (
				<label key={style} className="onboarding-style">
					<input
						type="radio"
						name="bloom-style"
						checked={style === picked}
						onChange={() => onPick(style)}
					/>
					<Scene style={style} apps={apps} />
					<b>{t(`onboarding.style.${style}`)}</b>
					<small>{t(`onboarding.style.${style}Text`)}</small>
					<span className="onboarding-style-check" aria-hidden="true">
						<Check size={11} strokeWidth={3.4} />
					</span>
				</label>
			))}
		</div>
	);
}
