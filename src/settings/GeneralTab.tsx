import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
	BatteryWarning,
	CircleArrowUp,
	Clock,
	Compass,
	Languages,
	Layers,
	LogOut,
	Power,
	RefreshCw,
	RotateCcw
} from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { t, useTranslation } from "../i18n";
import { LanguageOptions, translated } from "./LanguageOptions";
import { ProfilesSection } from "./ProfilesSection";
import { Range, Switch } from "./controls";
import { SettingRow } from "./SettingRow";
import type { useSettings } from "./useSettings";

const TRANSLATING_URL = "https://github.com/Albeiro999/bloom-es/blob/plus/TRANSLATING.md";

export function GeneralTab({ settings }: { settings: ReturnType<typeof useSettings> }) {
	const { locale } = useTranslation();
	const [setupError, setSetupError] = useState("");
	const openSetup = async () => {
		setSetupError("");
		try {
			if (!(await settings.flushPendingSaves()))
				throw new Error(t("ui.generalTab.saveBeforeSetup"));
			await invoke("open_onboarding");
		} catch (error) {
			setSetupError(error instanceof Error ? error.message : String(error));
		}
	};

	return (
		<>
			<div className="setting-group">
				<SettingRow
					previewId="language"
					icon={Languages}
					label={t("settings.general.language")}
					desc={t("settings.general.languageDesc")}
				>
					<select
						className="settings-select"
						value={settings.language}
						onChange={(e) => settings.handleLanguageChange(e.target.value)}
					>
						<option value="system">{t("settings.general.languageSystem")}</option>
						<LanguageOptions />
					</select>
				</SettingRow>
				<p className="setting-note">
					{translated(locale) < 100 &&
						`${t("settings.general.languageMissing", { percent: translated(locale) })} `}
					<button type="button" className="setting-link" onClick={() => openUrl(TRANSLATING_URL)}>
						{t("settings.general.languageHelp")}
					</button>
				</p>
				<SettingRow
					previewId="launch-at-login"
					icon={Power}
					label={t("settings.general.launchAtLogin")}
					desc={t("settings.general.launchAtLoginDesc")}
				>
					<Switch checked={settings.autostart} onChange={settings.toggleAutostart} />
				</SettingRow>
				<SettingRow
					previewId="24-hour-time"
					icon={Clock}
					label={t("settings.general.time24h")}
					desc={t("settings.general.time24hDesc")}
				>
					<Switch checked={settings.timeFormat24h} onChange={settings.toggleTimeFormat24h} />
				</SettingRow>
				<SettingRow
					previewId="low-battery-alert"
					icon={BatteryWarning}
					label={t("settings.general.lowBattery")}
					desc={t("settings.plus.lowBatteryDesc")}
				>
					<Range
						min={5}
						max={50}
						step={5}
						value={settings.lowBatteryThreshold}
						text={`${settings.lowBatteryThreshold} %`}
						onChange={settings.handleThresholdChange}
					/>
				</SettingRow>
				<SettingRow
					previewId="update-indicator"
					icon={CircleArrowUp}
					label={t("settings.general.updateIndicator")}
					desc={t("settings.general.updateIndicatorDesc")}
				>
					<Switch
						checked={settings.showUpdateIndicator}
						onChange={settings.toggleUpdateIndicator}
					/>
				</SettingRow>
			</div>

			<div className="setting-group">
				<SettingRow
					previewId="automatic-profiles"
					icon={Layers}
					label={t("settings.general.profiles")}
					desc={t("settings.plus.profiles.desc")}
					on={settings.profilesEnabled}
					more={
						<>
							<ProfilesSection
								profiles={settings.profiles}
								active={settings.profileActive}
								onSave={settings.handleSaveCurrentAsProfile}
								onRemove={settings.handleRemoveProfiles}
								onRules={settings.handleProfileRules}
							/>
							<p className="setting-note">{t("settings.plus.profiles.note")}</p>
						</>
					}
				>
					<Switch checked={settings.profilesEnabled} onChange={settings.toggleProfilesEnabled} />
				</SettingRow>
			</div>

			<h2 className="setting-group-label">Bloom</h2>
			<div className="setting-group">
				<SettingRow
					previewId="welcome-to-bloom"
					icon={Compass}
					label={t("settings.plus.setup.title")}
					desc={t("settings.plus.setup.desc")}
					action
					onClick={() => void openSetup()}
				/>
				{setupError && (
					<p className="setting-warning" role="alert">
						{setupError}
					</p>
				)}
				<SettingRow
					previewId="restart-bloom"
					icon={RefreshCw}
					label={t("settings.general.restart")}
					desc={t("settings.general.restartDesc")}
					action
					onClick={settings.restartBloom}
				/>
				<SettingRow
					previewId="reset-to-defaults"
					icon={RotateCcw}
					label={t("settings.general.reset")}
					desc={t("settings.general.resetDesc")}
					action
					danger
					onClick={settings.resetToDefaults}
				/>
				<SettingRow
					previewId="quit-bloom"
					icon={LogOut}
					label={t("settings.general.quit")}
					desc={t("settings.general.quitDesc")}
					action
					danger
					onClick={settings.quitBloom}
				/>
			</div>
		</>
	);
}
