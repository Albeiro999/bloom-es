import { useEffect, useState } from "react";
import { Download, FileDown, Upload } from "lucide-react";
import { getName } from "@tauri-apps/api/app";
import { openUrl } from "@tauri-apps/plugin-opener";
import { GithubIcon } from "../icons";
import { SettingRow } from "./SettingRow";
import { t, useTranslation } from "../i18n";

// bloom-es: this build is maintained at the Spanish fork. Updates are turned
// off (the upstream manifest would replace this build with the English one),
// so new versions are downloaded from the fork's Releases page.
const BLOOM_ES_REPO_URL = "https://github.com/Albeiro999/bloom-es";
const BLOOM_ES_RELEASES_URL = `${BLOOM_ES_REPO_URL}/releases`;

interface AboutTabProps {
	appVersion: string;
	exportStatus: string;
	importStatus: string;
	handleExportSettings: () => void;
	handleImportSettings: () => void;
}

export function AboutTab({
	appVersion,
	exportStatus,
	importStatus,
	handleExportSettings,
	handleImportSettings
}: AboutTabProps) {
	useTranslation();
	// The Lite build is a separate app ("Bloom Lite") built from the same code.
	const [appName, setAppName] = useState("Bloom");
	useEffect(() => {
		getName()
			.then((name) => setAppName(/lite/i.test(name) ? "Bloom Lite" : "Bloom"))
			.catch(() => {});
	}, []);

	const getExportLabel = () => {
		if (exportStatus === "exporting") return t("settings.about.exporting");
		if (exportStatus === "success") return t("settings.about.exported");
		if (exportStatus === "error") return t("ui.aboutTab.exportFailedTryAgain");
		return t("settings.about.export");
	};

	const getImportLabel = () => {
		if (importStatus === "importing") return t("settings.about.importing");
		if (importStatus === "success") return t("settings.about.imported");
		if (importStatus === "error") return t("ui.aboutTab.importFailedCheckTheFileAndTryAgain");
		return t("settings.about.import");
	};

	return (
		<div className="about-tab-container">
			<div className="about-header">
				<img
					src="/bloom.png"
					className="about-logo"
					alt={t("ui.aboutTab.bloomLogo")}
					draggable={false}
				/>
				<h1 className="about-title">{appName}</h1>
				<p className="about-version">{t("settings.about.version", { version: appVersion })}</p>
				<p className="about-credit">
					{t("settings.about.madeWith")} <span className="about-heart">❤️</span>{" "}
					{t("settings.about.by")}{" "}
					<button
						className="about-author"
						onClick={() => openUrl("https://github.com/SehajveerSingh2005")}
						title={t("settings.about.authorTitle")}
					>
						<GithubIcon size={12} />
						<span>{t("ui.aboutTab.sehaz")}</span>
					</button>
				</p>
				<p className="about-credit">
					{t("settings.about.esCredit")}{" "}
					<button
						className="about-author"
						onClick={() => openUrl(BLOOM_ES_REPO_URL)}
						title={t("settings.about.esAuthorTitle")}
					>
						<GithubIcon size={12} />
						<span>Albeiro999</span>
					</button>
				</p>
			</div>

			<div className="setting-group-label">{t("settings.groups.updates")}</div>
			<div className="setting-group">
				<SettingRow
					icon={Download}
					label={t("settings.about.downloadVersions")}
					desc={t("settings.about.downloadVersionsDesc", { version: appVersion })}
					action
					divider={false}
					onClick={() => openUrl(BLOOM_ES_RELEASES_URL)}
				/>
			</div>

			<div className="setting-group-label setting-group-label--spaced">
				{t("settings.groups.data")}
			</div>
			<div className="setting-group">
				<SettingRow
					icon={FileDown}
					label={getExportLabel()}
					desc={t("settings.about.exportDesc")}
					action
					onClick={handleExportSettings}
				/>
				<SettingRow
					icon={Upload}
					label={getImportLabel()}
					desc={t("settings.about.importDesc")}
					action
					divider={false}
					onClick={handleImportSettings}
				/>
			</div>
		</div>
	);
}
