import {
	memo,
	useEffect,
	useId,
	useRef,
	useState,
	type ComponentType,
	type CSSProperties
} from "react";
import {
	ArrowUpRight,
	ChevronRight,
	ClipboardList,
	Folders,
	Leaf,
	ListChecks,
	SquareMenu,
	TextSearch
} from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { BloomFace } from "../components/BloomFace";
import { PETALS } from "../components/BloomFlower";
import { t, useTranslation } from "../i18n";
import { RELEASES_URL } from "../updater";
import { inside, Switch } from "./controls";
import { useSteady } from "./steady";
import { hotkeyLabel } from "./types";
import type { useSettings } from "./useSettings";
import {
	CapturesDemo,
	ControlDemo,
	FlowerDemo,
	GreetingDemo,
	IconsDemo,
	LensDemo,
	LyricsDemo,
	PrivacyDemo,
	RemindersDemo,
	SearchDemo,
	ThemesDemo,
	WeatherDemo,
	type DemoProps
} from "./whatsNewDemos";
import "./WhatsNewTab.css";

export interface WhatsNewTabProps {
	settings: ReturnType<typeof useSettings>;
	/** Goes to the tab and row where something is set up. */
	onGoTo: (tab: string, previewId?: string) => void;
}

function Hero({ version }: { version: string }) {
	return (
		<header className="news-hero">
			<svg viewBox="0 0 508 196" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
				{PETALS.map((color, i) => (
					<path
						key={i}
						fill={color}
						style={{ "--i": i, "--turn": `${i * 30}deg` } as CSSProperties}
						d="M0 0C-34-28-27-100 0-100S34-28 0 0z"
					/>
				))}
			</svg>
			<BloomFace />
			<h2>
				Bloom Plus <b>{version.split(".").slice(0, 2).join(".")}</b>
			</h2>
			<p>{t("settings.news.hero")}</p>
		</header>
	);
}

/** Something new: seen moving, told in a line, and turned on right there. */
const Novelty = memo(function Novelty({
	id,
	demo: Demo,
	tab,
	row,
	wide,
	line,
	on,
	onToggle,
	onGoTo,
	settings
}: {
	id: string;
	demo: ComponentType<DemoProps>;
	/** Where it is set up. */
	tab: string;
	row: string;
	wide?: boolean;
	line?: string;
	on?: boolean;
	onToggle?: () => void;
	onGoTo: WhatsNewTabProps["onGoTo"];
	settings: DemoProps["settings"];
}) {
	useTranslation();
	const title = useId();
	const card = useRef<HTMLElement>(null);
	const [live, setLive] = useState(false);
	useEffect(() => {
		const sight = new IntersectionObserver(([entry]) => setLive(entry.isIntersecting), {
			threshold: 0.4
		});
		sight.observe(card.current!.firstElementChild!);
		return () => sight.disconnect();
	}, []);
	// The switch is named after its card.
	useEffect(() => {
		card.current!.querySelector("input")?.setAttribute("aria-labelledby", title);
	}, []);
	return (
		<section ref={card} className={wide ? "news is-wide" : "news"}>
			<div className={`news-stage is-${id}`} data-live={live} aria-hidden="true">
				<Demo live={live} settings={settings} />
			</div>
			<div className="news-text">
				<button type="button" className="news-name" onClick={() => onGoTo(tab, row)}>
					<span id={title}>{t(`settings.news.${id}.title`)}</span>
					<ChevronRight size={13} strokeWidth={2.5} aria-hidden="true" />
				</button>
				<p>{line ?? t(`settings.news.${id}.line`)}</p>
			</div>
			{onToggle && <Switch checked={!!on} onChange={onToggle} />}
		</section>
	);
});

const ALSO = [
	{ id: "menus", icon: SquareMenu },
	{ id: "folders", icon: Folders },
	{ id: "notes", icon: ListChecks },
	{ id: "clipboard", icon: ClipboardList },
	{ id: "find", icon: TextSearch },
	{ id: "light", icon: Leaf }
];

/** What this version brings, with a switch to turn on each new thing. */
export const WhatsNewTab = memo(function WhatsNewTab({ settings, onGoTo }: WhatsNewTabProps) {
	useTranslation();
	const flowers = settings.dockIconStyle === "bloom";
	const [toggleReminders, remindersOn] = inside(
		settings.calendarEnabled,
		settings.toggleCalendar,
		settings.remindersEnabled,
		settings.toggleReminders
	);
	const [toggleLyrics, lyricsOn] = inside(
		settings.musicModeEnabled,
		settings.toggleMusicMode,
		settings.lyricsEnabled,
		settings.toggleLyrics
	);
	const toggles = useSteady({
		icons: () => settings.handleDockIconStyleChange(flowers ? "system" : "bloom"),
		reminders: toggleReminders,
		lyrics: toggleLyrics
	});
	const drawn = useSteady<DemoProps["settings"]>({
		dockIconStyle: settings.dockIconStyle,
		dockIconTone: settings.dockIconTone,
		searchHotkey: settings.searchHotkey,
		timeFormat24h: settings.timeFormat24h,
		weatherEnabled: settings.weatherEnabled,
		notchWeatherEnabled: settings.notchWeatherEnabled
	});
	const novelty = (
		id: string,
		demo: ComponentType<DemoProps>,
		[tab, row]: [tab: string, row: string],
		onToggle?: () => void,
		on?: boolean,
		more?: { wide?: boolean; line?: string }
	) => (
		<Novelty
			id={id}
			demo={demo}
			on={on}
			onToggle={onToggle}
			tab={tab}
			row={row}
			onGoTo={onGoTo}
			settings={drawn}
			{...more}
		/>
	);

	return (
		<div className="whats-new">
			<Hero version={settings.appVersion} />
			{novelty("icons", IconsDemo, ["dock", "icon-style"], toggles.icons, flowers, { wide: true })}
			{novelty("flower", FlowerDemo, ["dock", "icon-style"])}
			{novelty("themes", ThemesDemo, ["appearance", "themes"])}
			{novelty(
				"search",
				SearchDemo,
				["tools", "search-enabled"],
				settings.toggleSearch,
				settings.searchEnabled,
				{
					wide: true,
					line: t("settings.news.search.line", {
						keys: hotkeyLabel(settings.searchHotkey)
					})
				}
			)}
			{novelty("reminders", RemindersDemo, ["tools", "reminders"], toggles.reminders, remindersOn)}
			{novelty(
				"captures",
				CapturesDemo,
				["tools", "captures"],
				settings.toggleCaptures,
				settings.capturesEnabled
			)}
			{novelty(
				"weather",
				WeatherDemo,
				["notch", "notch-weather-panel"],
				settings.toggleNotchWeather,
				settings.notchWeatherEnabled,
				{ wide: true }
			)}
			{novelty("lyrics", LyricsDemo, ["notch", "synced-lyrics"], toggles.lyrics, lyricsOn)}
			{novelty("lens", LensDemo, ["dock", "dock-lens"], settings.toggleDockLens, settings.dockLens)}
			{novelty(
				"greeting",
				GreetingDemo,
				["notch", "day-greeting"],
				settings.toggleDayGreeting,
				settings.dayGreeting,
				{ wide: true }
			)}
			{novelty(
				"control",
				ControlDemo,
				["notch", "control-buttons"],
				settings.toggleControlsPanel,
				settings.controlsPanelEnabled
			)}
			{novelty(
				"privacy",
				PrivacyDemo,
				["notch", "privacy-dot"],
				settings.togglePrivacyIndicator,
				settings.privacyIndicator
			)}
			<footer className="news-also">
				<h2>{t("settings.news.also.title")}</h2>
				<ul>
					{ALSO.map(({ id, icon: Icon }) => (
						<li key={id}>
							<Icon size={16} strokeWidth={1.75} aria-hidden="true" />
							{t(`settings.news.also.${id}`)}
						</li>
					))}
				</ul>
				<button type="button" className="settings-button" onClick={() => openUrl(RELEASES_URL)}>
					{t("settings.news.also.all")}
					<ArrowUpRight size={14} strokeWidth={2} aria-hidden="true" />
				</button>
			</footer>
		</div>
	);
});
