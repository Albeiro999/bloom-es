import { useEffect, useState, type CSSProperties } from "react";
import { Check } from "lucide-react";
import { t, useTranslation } from "../i18n";
import { ThemeScene } from "./ThemeScene";
import {
	applyLook,
	isActive,
	keepOwnLook,
	ownLook,
	paintOf,
	THEMES,
	type Look,
	type OwnLook,
	type Paint,
	type Theme
} from "./themes";
import "./ThemeGallery.css";

/** What is on now, as it is on now: it follows the rows below. */
const LIVE: Paint = {
	glass: "var(--bloom-bg)",
	ink: "var(--bloom-text)",
	accent: "var(--bloom-accent)"
};

function Card({
	id,
	name,
	mood,
	paint,
	active,
	onChoose
}: {
	id: string;
	name: string;
	mood: string;
	paint: Paint;
	active: boolean;
	onChoose: () => void;
}) {
	return (
		<label className="theme-card">
			<input type="radio" name="theme" checked={active} onChange={onChoose} />
			<span
				className="theme-card-picture"
				style={
					{
						"--glass": paint.glass,
						"--ink": paint.ink,
						"--accent": paint.accent
					} as CSSProperties
				}
			>
				<ThemeScene id={id} />
				<span className="theme-card-check">
					<Check size={11} strokeWidth={3} aria-hidden="true" />
				</span>
			</span>
			<span className="theme-card-name">{name}</span>
			<span className="theme-card-mood">{mood}</span>
		</label>
	);
}

/** Ready-made looks: one click changes the Island, the Dock and their windows.
 * A look of the user's own keeps its place among them. */
export function ThemeGallery({
	look,
	onSave
}: {
	look: Look;
	onSave: (entries: Record<string, string>) => Promise<unknown>;
}) {
	useTranslation();
	const [kept, setKept] = useState(ownLook);
	// The one just chosen, until it is all in place: the mix seen meanwhile is nobody's.
	const [coming, setComing] = useState<Theme | OwnLook | null>(null);
	useEffect(() => {
		// By name: another one may have been chosen before this runs.
		if (coming && isActive(coming, look)) setComing((now) => (now === coming ? null : now));
	}, [coming, look]);
	const current = THEMES.find((theme) => (coming ? theme === coming : isActive(theme, look)));

	const wear = (chosen: Theme | OwnLook) => {
		setComing(chosen);
		applyLook(chosen.look, onSave).catch((error) => {
			console.error("Failed to apply the look:", error);
			setComing((now) => (now === chosen ? null : now));
		});
	};

	const choose = (theme: Theme) => {
		if (!current && !coming) {
			const root = getComputedStyle(document.documentElement);
			const own = {
				look,
				paint: {
					glass: root.getPropertyValue("--bloom-bg"),
					ink: root.getPropertyValue("--bloom-text"),
					accent: root.getPropertyValue("--bloom-accent")
				}
			};
			keepOwnLook(own);
			setKept(own);
		}
		wear(theme);
	};

	const card = (theme: Theme) => (
		<Card
			key={theme.id}
			id={theme.id}
			name={theme.name}
			mood={t(theme.world ? `styles16.places.${theme.id}Mood` : `settings.themes.${theme.id}Mood`)}
			paint={paintOf(theme)}
			active={theme === current}
			onChoose={() => choose(theme)}
		/>
	);

	const [bloom, ...places] = THEMES;
	const world = places.filter((theme) => theme.world);
	return (
		<div
			className="theme-gallery"
			role="radiogroup"
			aria-label={t("settings.themes.title")}
			data-preview-id="themes"
		>
			{card(bloom)}
			{(kept || !current) && (
				<Card
					id="own"
					name={t("settings.themes.own")}
					mood={t("settings.themes.ownMood")}
					paint={current ? kept!.paint : LIVE}
					active={!current}
					onChoose={() => wear(kept!)}
				/>
			)}
			{places.filter((theme) => !theme.world).map(card)}
			<div className="theme-world" role="group" aria-labelledby="theme-world-title">
				<div className="theme-world-title" id="theme-world-title">
					{t("styles16.places.title")}
				</div>
				{world.map(card)}
			</div>
		</div>
	);
}
