import { memo, useContext } from "react";
import {
	Archive,
	BellPlus,
	Camera,
	ClipboardList,
	Download,
	Search,
	StickyNote
} from "lucide-react";
import { t, useTranslation } from "../i18n";
import { isImeComposing } from "../ime";
import { isSearchUrl } from "../search/sources";
import { hotkeyClash } from "../searchHotkey";
import { AgentIntegrations } from "./AgentIntegrations";
import { HiddenOutputs } from "./HiddenOutputs";
import { HotkeyPicker } from "./HotkeyPicker";
import { inside, lastPanel, Switch } from "./controls";
import { SettingRow } from "./SettingRow";
import { OwnRow, StoredSwitch } from "./storeControls";
import { SettingsViewContext } from "./settingsView";
import { SEARCH_ENGINES } from "./types";
import type { useSettings } from "./useSettings";

const HOTKEY_NOTICE_KEYS = {
	"in-use": "settings.plus.search.inUse",
	invalid: "settings.plus.search.invalid",
	replaced: "settings.plus.search.replaced"
};

const ENGINE_NAMES: Record<(typeof SEARCH_ENGINES)[number], string> = {
	google: "Google",
	bing: "Bing",
	duckduckgo: "DuckDuckGo",
	brave: "Brave"
};

/** What Bloom does for you, wherever it shows: the search, notes, files and agents. */
export const ToolsTab = memo(function ToolsTab({
	settings
}: {
	settings: ReturnType<typeof useSettings>;
}) {
	useTranslation();
	const clash = hotkeyClash(settings.searchHotkey);
	const view = useContext(SettingsViewContext);
	const lastOne = (on: boolean) => lastPanel(on, settings.enabledPanelCount);
	// They live under the calendar.
	const [toggleReminders, remindersOn] = inside(
		settings.calendarEnabled,
		settings.toggleCalendar,
		settings.remindersEnabled,
		settings.toggleReminders
	);

	return (
		<>
			<div className="setting-group">
				<SettingRow
					previewId="search-enabled"
					icon={Search}
					label={t("settings.plus.search.title")}
					desc={t("settings.plus.search.desc")}
					on={settings.searchEnabled}
					more={
						<>
							<SettingRow
								previewId="search-hotkey"
								label={t("settings.plus.search.hotkey")}
								desc={
									settings.searchHotkeyNotice ? undefined : t("settings.plus.search.hotkeyDesc")
								}
							>
								<HotkeyPicker
									value={settings.searchHotkey}
									invalid={/in-use|invalid/.test(settings.searchHotkeyNotice ?? "")}
									onChange={(hotkey) => void settings.changeSearchHotkey(hotkey)}
								/>
							</SettingRow>
							{clash && (
								<p className="setting-note" role="status">
									{t(`settings.plus.search.clash.${clash}`)}
								</p>
							)}
							{settings.searchHotkeyNotice && (
								<p
									className={
										settings.searchHotkeyNotice === "replaced" ? "setting-note" : "setting-warning"
									}
									role="alert"
								>
									{t(HOTKEY_NOTICE_KEYS[settings.searchHotkeyNotice])}
								</p>
							)}
							<OwnRow previewId="search-win-key">
								<StoredSwitch name="bloom-search-win-key" />
							</OwnRow>
							<SettingRow
								previewId="search-files"
								label={t("settings.plus.search.files")}
								desc={t("settings.plus.search.filesDesc")}
							>
								<Switch checked={settings.searchFiles} onChange={settings.toggleSearchFiles} />
							</SettingRow>
							<OwnRow previewId="search-bookmarks">
								<StoredSwitch name="bloom-search-bookmarks" />
							</OwnRow>
							<SettingRow previewId="search-engine" label={t("settings.plus.search.engine")}>
								<select
									className="settings-select"
									value={settings.searchEngine}
									onChange={(e) => settings.changeSearchEngine(e.target.value)}
								>
									{SEARCH_ENGINES.map((engine) => (
										<option key={engine} value={engine}>
											{ENGINE_NAMES[engine]}
										</option>
									))}
								</select>
							</SettingRow>
							<SettingRow
								previewId="search-url"
								label={t("settings.plus.search.url")}
								desc={t("settings.plus.search.urlDesc")}
							>
								<input
									key={settings.searchUrl}
									type="url"
									className="settings-input"
									placeholder="https://…?q=%s"
									spellCheck={false}
									aria-label={t("settings.plus.search.url")}
									aria-invalid={
										(settings.searchUrl !== "" && !isSearchUrl(settings.searchUrl)) || undefined
									}
									defaultValue={settings.searchUrl}
									onBlur={(e) => {
										const url = e.target.value.trim();
										if (url !== settings.searchUrl) settings.changeSearchUrl(url);
									}}
									onKeyDown={(e) => {
										if (e.key === "Enter" && !isImeComposing(e)) e.currentTarget.blur();
									}}
								/>
							</SettingRow>
							{settings.searchUrl !== "" && !isSearchUrl(settings.searchUrl) && (
								<p className="setting-warning" role="alert">
									{t("settings.plus.search.urlInvalid")}
								</p>
							)}
						</>
					}
				>
					<Switch checked={settings.searchEnabled} onChange={() => void settings.toggleSearch()} />
				</SettingRow>
			</div>

			<h2 className="setting-group-label">{t("settings.plus.tools.keep")}</h2>
			<div className="setting-group">
				<SettingRow
					previewId="reminders"
					icon={BellPlus}
					label={t("settings.plus.reminders.title")}
					desc={t("settings.plus.reminders.desc")}
				>
					<Switch checked={remindersOn} onChange={toggleReminders} />
				</SettingRow>
				<SettingRow
					previewId="notes"
					icon={StickyNote}
					label={t("settings.notch.notes")}
					desc={t("settings.notch.notesDesc")}
				>
					<Switch
						checked={settings.notesPanelEnabled}
						onChange={settings.toggleNotesPanel}
						{...lastOne(settings.notesPanelEnabled)}
					/>
				</SettingRow>
				<SettingRow
					previewId="clipboard"
					icon={ClipboardList}
					label={t("settings.notch.clipboard")}
					desc={t("settings.notch.clipboardDesc")}
					on={settings.clipboardPanelEnabled}
					more={
						<SettingRow
							previewId="clipboard-persist"
							label={t("settings.notch.clipboardPersist")}
							desc={t("settings.notch.clipboardPersistDesc")}
						>
							<Switch
								checked={settings.clipboardPersist}
								onChange={settings.toggleClipboardPersist}
							/>
						</SettingRow>
					}
				>
					<Switch
						checked={settings.clipboardPanelEnabled}
						onChange={settings.toggleClipboardPanel}
						{...lastOne(settings.clipboardPanelEnabled)}
					/>
				</SettingRow>
			</div>

			<h2 className="setting-group-label">{t("settings.plus.filesGroup")}</h2>
			<div className="setting-group">
				<SettingRow
					previewId="captures"
					icon={Camera}
					label={t("settings.plus.captures.title")}
					desc={t("settings.plus.captures.desc")}
				>
					<Switch checked={settings.capturesEnabled} onChange={settings.toggleCaptures} />
				</SettingRow>
				<SettingRow
					previewId="transfers"
					icon={Download}
					label={t("settings.notch.transfers")}
					desc={t("settings.notch.transfersDesc")}
				>
					<Switch
						checked={settings.notchTransfersEnabled}
						onChange={settings.toggleNotchTransfers}
					/>
				</SettingRow>
				<SettingRow
					previewId="keep-items"
					icon={Archive}
					label={t("ui.notchTab.keepItems")}
					desc={t("ui.notchTab.keepShelfItemsAfterBloomCloses")}
				>
					<Switch checked={settings.shelfPersist} onChange={settings.toggleShelfPersist} />
				</SettingRow>
			</div>

			<h2 className="setting-group-label">{t("settings5b.groups.sound")}</h2>
			<div className="setting-group">
				<HiddenOutputs />
			</div>

			{!view?.short && (
				<AgentIntegrations
					enabled={settings.agentAlertsEnabled}
					onToggle={settings.toggleAgentAlerts}
				/>
			)}
		</>
	);
});
