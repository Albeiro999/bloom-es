import { memo, lazy, Suspense, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
	CircleArrowUp,
	CircleCheck,
	ClipboardCheck,
	ClipboardCopy,
	FileDown,
	LoaderCircle,
	ShieldCheck,
	Tag,
	Upload,
	WifiOff
} from "lucide-react";
import { BloomFace } from "../components/BloomFace";
import { t, useTranslation } from "../i18n";
import { GithubIcon } from "../icons";
import { listen } from "../tauriEvent";
import {
	canInstallDirectly,
	findNewRelease,
	RELEASES_URL,
	REPO_URL,
	type NewRelease
} from "../updater";
import { FullBackupRow } from "./FullBackupRow";
import { SettingRow } from "./SettingRow";
import { gatherReport } from "./supportReport";
import "./AboutTab.css";

const PrivacyLicenses = lazy(async () => ({
	default: (await import("./PrivacyLicenses")).PrivacyLicenses
}));

const ORIGINAL_URL = "https://github.com/little-systems/bloom";
const ORIGINAL_AUTHOR_URL = "https://github.com/SehajveerSingh2005";

interface AboutTabProps {
	appVersion: string;
	exportStatus: string;
	importStatus: string;
	handleExportSettings: () => void;
	handleImportSettings: () => void;
	onGoTo: (tab: string, previewId?: string) => void;
}

function Person({ name, title, url }: { name: string; title: string; url: string }) {
	return (
		<button type="button" className="about-author" title={title} onClick={() => openUrl(url)}>
			<GithubIcon size={12} />
			{name}
		</button>
	);
}

const Spinner = (props: object) => <LoaderCircle {...props} className="about-spin" />;

/** Looks for a new version when asked, and says what it found. */
function CheckRow({ current }: { current: string }) {
	const [result, setResult] = useState<"idle" | "checking" | "latest" | "offline" | NewRelease>(
		"idle"
	);
	const [direct, setDirect] = useState(false);
	const [install, setInstall] = useState<"idle" | "busy" | "failed">("idle");
	const [progress, setProgress] = useState<number | null>(null);
	const check = async () => {
		setResult("checking");
		setDirect(false);
		const answer = await findNewRelease(current).then(
			(found) => found ?? ("latest" as const),
			() => "offline" as const
		);
		setResult(answer);
		// The signed updater may take a while: the download is offered meanwhile.
		if (typeof answer === "object") setDirect(await canInstallDirectly(answer.version));
	};
	useEffect(() => {
		const unlisten = listen<{ status: string; progress?: number }>(
			"auto-update-status",
			({ payload }) => {
				if (payload.status === "downloading") setProgress(payload.progress ?? null);
			}
		);
		return () => void unlisten.then((stop) => stop());
	}, []);
	// Only ever on a click.
	const installNow = () => {
		setInstall("busy");
		void invoke("install_update").catch((error) => {
			console.error("Could not install the update:", error);
			setInstall("failed");
		});
	};
	const found = typeof result === "object" ? result : null;
	const state = found ? "found" : (result as Exclude<typeof result, NewRelease>);
	const { icon, label, desc, button } = {
		idle: {
			icon: CircleArrowUp,
			label: t("settings.plus.about.check"),
			desc: t("settings.plus.about.checkDesc"),
			button: t("settings.plus.about.checkAction")
		},
		checking: {
			icon: Spinner,
			label: t("settings.plus.about.check"),
			desc: t("settings.plus.about.checkDesc"),
			button: t("settings.plus.about.checking")
		},
		latest: {
			icon: CircleCheck,
			label: t("settings.plus.about.latest"),
			desc: t("settings.plus.about.checkDesc"),
			button: t("settings.plus.about.checkAction")
		},
		offline: {
			icon: WifiOff,
			label: t("settings.plus.about.offline"),
			desc: t("settings.plus.about.offlineDesc"),
			button: t("settings.plus.about.retry")
		},
		found: {
			icon: CircleArrowUp,
			label: t("settings.plus.about.found", { version: found?.version ?? "" }),
			desc:
				install === "failed"
					? t("settings.plus.about.installFailed")
					: install === "busy" && progress !== null
						? t("settings.plus.about.downloading", { progress })
						: t("settings.plus.about.foundDesc"),
			button: direct
				? t(install === "busy" ? "settings.plus.about.installing" : "settings.plus.about.install")
				: t("settings.plus.about.download")
		}
	}[state];
	return (
		<>
			<SettingRow previewId="about-check" icon={icon} label={label} desc={desc}>
				{found && direct && (
					<button type="button" className="setting-link" onClick={() => openUrl(found.url)}>
						{t("settings.plus.about.download")}
					</button>
				)}
				<button
					type="button"
					className={found ? "settings-button about-download" : "settings-button"}
					disabled={result === "checking" || install === "busy"}
					onClick={() => {
						if (!found) void check();
						else if (direct) installNow();
						else void openUrl(found.url);
					}}
				>
					{button}
				</button>
			</SettingRow>
			<span className="visually-hidden" role="status">
				{state !== "idle" && state !== "checking" && label}
			</span>
		</>
	);
}

/** Copies the report, and says so for a moment. */
function ReportRow({ version }: { version: string }) {
	const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
	const copy = async () => {
		const done = await gatherReport(version)
			.then(writeText)
			.then(
				() => true,
				() => false
			);
		setState(done ? "copied" : "failed");
	};
	return (
		<>
			<SettingRow
				previewId="about-support"
				icon={state === "copied" ? ClipboardCheck : ClipboardCopy}
				label={
					state === "copied"
						? t("settings.plus.about.reportCopied")
						: t("settings.plus.about.report")
				}
				desc={
					{
						idle: t("settings.plus.about.reportDesc"),
						copied: t("settings.plus.about.reportCopiedDesc"),
						failed: t("settings.plus.about.reportFailed")
					}[state]
				}
				action
				onClick={() => void copy()}
			/>
			<span className="visually-hidden" role="status">
				{state === "copied" && t("settings.plus.about.reportCopied")}
				{state === "failed" && t("settings.plus.about.reportFailed")}
			</span>
		</>
	);
}

export const AboutTab = memo(function AboutTab({
	appVersion,
	exportStatus,
	importStatus,
	handleExportSettings,
	handleImportSettings,
	onGoTo
}: AboutTabProps) {
	useTranslation();
	const [privacyOpen, setPrivacyOpen] = useState(false);
	const exportLabel =
		{
			exporting: t("settings.about.exporting"),
			success: t("settings.about.exported"),
			error: t("ui.aboutTab.exportFailedTryAgain")
		}[exportStatus] ?? t("settings.about.export");
	const importLabel =
		{
			importing: t("settings.about.importing"),
			success: t("settings.about.imported"),
			error: t("ui.aboutTab.importFailedCheckTheFileAndTryAgain")
		}[importStatus] ?? t("settings.about.import");

	if (privacyOpen) {
		return (
			<Suspense>
				<PrivacyLicenses onBack={() => setPrivacyOpen(false)} onGoTo={onGoTo} />
			</Suspense>
		);
	}
	return (
		<>
			<div className="about-header">
				<div className="about-face">
					<BloomFace />
				</div>
				<h2 className="about-title">Bloom Plus</h2>
				<p className="about-version">{t("settings.plus.about.version", { version: appVersion })}</p>
				<p className="about-credit">
					{t("settings.about.esCredit")}
					<Person name="Albeiro999" title={t("settings.about.esAuthorTitle")} url={REPO_URL} />
				</p>
				<p className="about-credit">
					{t("settings.plus.about.basedOn")}
					<Person
						name={t("ui.aboutTab.sehaz")}
						title={t("settings.about.authorTitle")}
						url={ORIGINAL_AUTHOR_URL}
					/>
				</p>
				<p className="about-license">
					{t("settings.plus.about.license")} ·{" "}
					<button type="button" onClick={() => openUrl(REPO_URL)}>
						{t("settings.plus.about.source")}
					</button>{" "}
					·{" "}
					<button type="button" onClick={() => openUrl(ORIGINAL_URL)}>
						{t("settings.plus.about.original")}
					</button>
				</p>
			</div>

			<div className="setting-group-label">{t("settings.groups.updates")}</div>
			<div className="setting-group">
				<CheckRow current={appVersion} />
				<SettingRow
					previewId="about-download"
					icon={Tag}
					label={t("settings.plus.about.releases")}
					desc={t("settings.plus.about.releasesDesc")}
					action
					onClick={() => openUrl(RELEASES_URL)}
				/>
			</div>

			<div className="setting-group-label">{t("settings.groups.data")}</div>
			<div className="setting-group">
				<SettingRow
					previewId="export-settings"
					icon={FileDown}
					label={exportLabel}
					desc={t("settings.about.exportDesc")}
					action
					onClick={handleExportSettings}
				/>
				<SettingRow
					previewId="import-settings"
					icon={Upload}
					label={importLabel}
					desc={t("settings.about.importDesc")}
					action
					onClick={handleImportSettings}
				/>
				<FullBackupRow previewId="full-backup" />
			</div>

			<div className="setting-group-label">{t("settings.plus.about.support")}</div>
			<div className="setting-group">
				<SettingRow
					previewId="about-privacy"
					icon={ShieldCheck}
					label={t("settings.privacy.title")}
					desc={t("settings.privacy.desc")}
					action
					onClick={() => setPrivacyOpen(true)}
				/>
				<ReportRow version={appVersion} />
			</div>
		</>
	);
});
