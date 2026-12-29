import { useEffect, useRef } from "react";
import {
	ArrowLeft,
	Calendar,
	CloudSun,
	Coins,
	Languages,
	LocateFixed,
	MicVocal,
	RefreshCw,
	Search
} from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { t, useTranslation } from "../i18n";
import licenses from "./licenses.json";
import { SettingRow } from "./SettingRow";
import "./PrivacyLicenses.css";

/** Everything that leaves the PC, and the setting that stops it. */
const LEAVES = [
	{ id: "weather", icon: CloudSun, to: ["notch", "status-widgets"] },
	{ id: "weatherBackup", icon: CloudSun, to: ["notch", "status-widgets"] },
	{ id: "place", icon: LocateFixed, to: ["notch", "weather-my-city"] },
	{ id: "lyrics", icon: MicVocal, to: ["notch", "synced-lyrics"] },
	{ id: "updates", icon: RefreshCw, to: ["general", "update-indicator"] },
	{ id: "search", icon: Search, to: ["tools", "search-engine"] },
	{ id: "currency", icon: Coins, to: ["tools", "search-enabled"] },
	{ id: "calendarIcs", icon: Calendar, to: ["notch", "calendar"] },
	{ id: "translate", icon: Languages, to: ["tools", "search-translate"] }
] as const;

/** Where its texts are. */
const textsOf = (id: string) =>
	id === "translate" ? "platform6b.privacy.translate" : `settings.privacy.${id}`;

const CREDITS = [
	["Open-Meteo", "openMeteo", "https://open-meteo.com/"],
	["MET Norway", "metNorway", "https://api.met.no/"],
	["Frankfurter", "frankfurter", "https://frankfurter.dev/"],
	["GeoNames", "geoNames", "https://www.geonames.org/"],
	["GeoJS", "geoJs", "https://www.geojs.io/"],
	["LRCLIB", "lrclib", "https://lrclib.net/"],
	["Inter", "inter", "https://rsms.me/inter/"]
] as const;

const PAGES = {
	npm: "https://www.npmjs.com/package/",
	crates: "https://crates.io/crates/"
};

function Link({ url, children }: { url: string; children: string }) {
	return (
		<button type="button" className="privacy-link" onClick={() => openUrl(url)}>
			{children}
		</button>
	);
}

export function PrivacyLicenses({
	onBack,
	onGoTo
}: {
	onBack: () => void;
	onGoTo: (tab: string, previewId?: string) => void;
}) {
	useTranslation();
	const back = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		back.current?.focus({ preventScroll: true });
		back.current?.closest(".settings-content")?.scrollTo(0, 0);
	}, []);
	return (
		<div className="privacy">
			<button ref={back} type="button" className="settings-button privacy-back" onClick={onBack}>
				<ArrowLeft size={14} strokeWidth={2} aria-hidden="true" />
				{t("settings.tabs.about")}
			</button>

			<h2 className="setting-group-label">{t("settings.privacy.leaves")}</h2>
			<p className="privacy-text">{t("settings.privacy.promise")}</p>
			<div className="setting-group">
				{LEAVES.map(({ id, icon, to: [tab, row] }) => {
					const label = t(`${textsOf(id)}.title`);
					return (
						<SettingRow key={id} icon={icon} label={label} desc={t(`${textsOf(id)}.text`)}>
							<button
								type="button"
								className="settings-button"
								aria-label={`${t("settings.privacy.change")}: ${label}`}
								onClick={() => onGoTo(tab, row)}
							>
								{t("settings.privacy.change")}
							</button>
						</SettingRow>
					);
				})}
			</div>

			<h2 className="setting-group-label">{t("settings.privacy.credits")}</h2>
			<ul className="setting-group privacy-list">
				{CREDITS.map(([name, id, url]) => (
					<li key={id}>
						<Link url={url}>{name}</Link>
						<span>{t(`settings.privacy.creditOf.${id}`)}</span>
					</li>
				))}
			</ul>
			<p className="privacy-text">{t("settings.privacy.brands")}</p>

			<h2 className="setting-group-label">{t("settings.privacy.licenses")}</h2>
			<p className="privacy-text">{t("settings.privacy.licensesText")}</p>
			{(["npm", "crates"] as const).map((from) => (
				<details key={from} className="setting-group privacy-licenses">
					<summary>
						{t(`settings.privacy.${from}`)} ({licenses[from].length})
					</summary>
					<ul className="privacy-list">
						{licenses[from].map(([name, version, license]) => (
							<li key={`${name} ${version}`}>
								<Link url={PAGES[from] + name}>{name}</Link>
								<span>
									{version} · {license || t("settings.privacy.seeSource")}
								</span>
							</li>
						))}
					</ul>
				</details>
			))}
		</div>
	);
}
