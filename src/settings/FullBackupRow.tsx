import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Package } from "lucide-react";
import { getFormatLocale, t, tCount, useTranslation } from "../i18n";
import { errorMessage } from "../errorMessages";
import { SettingRow } from "./SettingRow";
import { backupHooks } from "./useSettings";

interface BackupInspection {
	path: string;
	exported_at: string;
	settings_count: number;
	apps: { name: string; path: string; exists: boolean }[];
	custom_icons_count: number;
	has_personal: boolean;
}

function dateOf(text: string): string {
	const date = new Date(text);
	return Number.isNaN(date.getTime())
		? text
		: date.toLocaleString(getFormatLocale(), { dateStyle: "long", timeStyle: "short" });
}

/** What the file brings, to be seen before any of it is applied. */
function Review({
	backup,
	onConfirm,
	onCancel
}: {
	backup: BackupInspection;
	onConfirm: (includePersonal: boolean, skipMissingApps: boolean) => void;
	onCancel: () => void;
}) {
	const [personal, setPersonal] = useState(false);
	const [skipMissing, setSkipMissing] = useState(true);
	const cancel = useRef<HTMLButtonElement>(null);
	useEffect(() => cancel.current?.focus(), []);
	const onKeyDown = (e: KeyboardEvent) => {
		if (e.key !== "Escape") return;
		// Not the Escape of the window.
		e.preventDefault();
		e.stopPropagation();
		onCancel();
	};
	const programs = (exists: boolean) => {
		const list = backup.apps.filter((app) => app.exists === exists);
		return (
			list.length > 0 && (
				<>
					<p className="setting-note">
						{t(exists ? "settings.about.backup.present" : "settings.about.backup.missing")}
					</p>
					<ul className="backup-apps">
						{list.map((app) => (
							<li key={app.path} title={app.path}>
								{app.name}
							</li>
						))}
					</ul>
				</>
			)
		);
	};
	return (
		<div
			className="setting-block"
			role="dialog"
			aria-label={t("settings.about.backup.review")}
			onKeyDown={onKeyDown}
		>
			<p className="setting-note">{t("settings.about.backup.review")}</p>
			<p className="setting-note">{backup.path}</p>
			<p className="setting-note">
				{dateOf(backup.exported_at)} ·{" "}
				{tCount("settings.about.backup.settings", backup.settings_count)} ·{" "}
				{tCount("settings.about.backup.icons", backup.custom_icons_count)}
			</p>
			{programs(true)}
			{programs(false)}
			{backup.apps.some((app) => !app.exists) && (
				<label className="backup-option">
					<input type="checkbox" checked={skipMissing} onChange={() => setSkipMissing((v) => !v)} />
					{t("settings.about.backup.skipMissing")}
				</label>
			)}
			{backup.has_personal && (
				<label className="backup-option">
					<input type="checkbox" checked={personal} onChange={() => setPersonal((v) => !v)} />
					{t("settings.about.backup.includePersonal")}
				</label>
			)}
			<button ref={cancel} type="button" className="settings-button" onClick={onCancel}>
				{t("common.cancel")}
			</button>
			<button
				type="button"
				className="settings-button"
				onClick={() => onConfirm(personal, skipMissing)}
			>
				{t("settings.about.backup.confirm")}
			</button>
		</div>
	);
}

/** Everything of this Bloom to one file, and back on another PC. */
export function FullBackupRow({ previewId }: { previewId: string }) {
	useTranslation();
	const [includePersonal, setIncludePersonal] = useState(false);
	const [backup, setBackup] = useState<BackupInspection | null>(null);
	const [busy, setBusy] = useState(false);
	const [status, setStatus] = useState<{ text: string; failed?: boolean } | null>(null);
	const importButton = useRef<HTMLButtonElement>(null);

	const run = async (action: () => Promise<string | null>) => {
		setBusy(true);
		setStatus(null);
		try {
			const done = await action();
			if (done) setStatus({ text: done });
		} catch (error) {
			console.error("Full copy failed:", error);
			setStatus({ text: errorMessage(error, t("settings.about.backup.failed")), failed: true });
		} finally {
			setBusy(false);
		}
	};
	const exportCopy = () =>
		run(async () => {
			await backupHooks.flush();
			const path = await invoke<string | null>("export_full_backup", {
				includePersonal
			});
			return path ? t("settings.about.exported") : null;
		});
	const inspect = () =>
		run(async () => {
			setBackup(await invoke<BackupInspection | null>("inspect_full_backup"));
			return null;
		});
	const close = () => {
		setBackup(null);
		// Once the button can take it again.
		setTimeout(() => importButton.current?.focus());
	};
	const apply = (personal: boolean, skipMissingApps: boolean) => {
		const path = backup!.path;
		close();
		void run(async () => {
			await backupHooks.flush();
			await invoke("apply_full_backup", { path, includePersonal: personal, skipMissingApps });
			await backupHooks.reload();
			return t("settings.about.imported");
		});
	};

	return (
		<>
			<SettingRow
				previewId={previewId}
				icon={Package}
				label={t("settings.about.backup.title")}
				desc={t("settings.about.backup.desc")}
			>
				<button
					type="button"
					className="settings-button"
					disabled={busy || !!backup}
					onClick={() => void exportCopy()}
				>
					{t("settings.about.backup.export")}
				</button>
				<button
					ref={importButton}
					type="button"
					className="settings-button"
					disabled={busy || !!backup}
					onClick={() => void inspect()}
				>
					{t("settings.about.backup.import")}
				</button>
			</SettingRow>
			<label className="setting-item backup-option">
				<span className="setting-info">
					<span className="setting-desc">{t("settings.about.backup.withPersonal")}</span>
				</span>
				<input
					type="checkbox"
					checked={includePersonal}
					onChange={() => setIncludePersonal((v) => !v)}
				/>
			</label>
			{backup && <Review backup={backup} onConfirm={apply} onCancel={close} />}
			{status && (
				<p
					className={status.failed ? "setting-warning" : "setting-note"}
					role={status.failed ? "alert" : "status"}
				>
					{status.text}
				</p>
			)}
		</>
	);
}
