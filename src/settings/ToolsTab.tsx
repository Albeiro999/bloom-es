import { lazy, memo, Suspense, useContext, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
	Archive,
	BellPlus,
	Camera,
	ClipboardList,
	Download,
	FileTerminal,
	Plug,
	Search,
	StickyNote,
	Store
} from "lucide-react";
import { setSettingValue } from "../hooks/useSettingStore";
import { t, useTranslation } from "../i18n";
import { isImeComposing } from "../ime";
import { SCRIPTS_KEY } from "../search/scripts";
import { isSearchUrl } from "../search/sources";
import {
	isTranslatorUrl,
	TRANSLATOR_KEY,
	TRANSLATOR_NAMES,
	TRANSLATOR_SECRET,
	TRANSLATOR_URL_KEY,
	TRANSLATOR_URLS,
	TRANSLATORS,
	type Translator
} from "../search/translate";
import { hotkeyClash } from "../searchHotkey";
import { REPO_URL } from "../updater";
import { AgentIntegrations } from "./AgentIntegrations";
import { HiddenOutputs } from "./HiddenOutputs";
import { HotkeyPicker } from "./HotkeyPicker";
import { inside, lastPanel, Switch } from "./controls";
import { SettingRow } from "./SettingRow";
import {
	OwnRow,
	StoredSelect,
	StoredSwitch,
	useJob,
	useStored,
	useStoredOn
} from "./storeControls";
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

/** The box of an address or a key, that is kept on leaving it. */
function Field({
	label,
	value,
	secret,
	placeholder,
	invalid,
	onSave
}: {
	label: string;
	value: string;
	secret?: boolean;
	placeholder?: string;
	invalid?: boolean;
	onSave: (value: string) => void;
}) {
	return (
		<input
			key={value}
			type={secret ? "password" : "url"}
			className="settings-input"
			autoComplete="off"
			spellCheck={false}
			placeholder={placeholder}
			aria-label={label}
			aria-invalid={invalid || undefined}
			defaultValue={value}
			onBlur={(e) => {
				const next = e.target.value.trim();
				if (next !== value) onSave(next);
			}}
			onKeyDown={(e) => {
				if (e.key === "Enter" && !isImeComposing(e)) e.currentTarget.blur();
			}}
		/>
	);
}

const EVERYTHING_KEY = "bloom-search-everything";

function EverythingRow({ disabled }: { disabled: boolean }) {
	const on = useStoredOn(EVERYTHING_KEY) && !disabled;
	const [missing, setMissing] = useState(false);
	useEffect(() => {
		setMissing(false);
		if (!on) return;
		let wanted = true;
		invoke<boolean>("is_everything_available").then(
			(found) => wanted && setMissing(!found),
			() => wanted && setMissing(true)
		);
		return () => {
			wanted = false;
		};
	}, [on]);
	return (
		<>
			<SettingRow
				previewId="search-everything"
				label={t("platform6b.rows.search-everything.title")}
				desc={t("platform6b.rows.search-everything.desc")}
			>
				<StoredSwitch name={EVERYTHING_KEY} disabled={disabled} />
			</SettingRow>
			{missing && (
				<p className="setting-note" role="status">
					{t("platform6b.tools.everythingMissing")}
				</p>
			)}
		</>
	);
}

function TranslatorRows() {
	const translator = useStored(TRANSLATOR_KEY);
	const url = useStored(TRANSLATOR_URL_KEY);
	// Not a setting: it stays in this PC, out of settings.json and of the backups.
	const [secret, setSecret] = useState(() => localStorage.getItem(TRANSLATOR_SECRET) ?? "");
	const usual = TRANSLATORS.includes(translator as Translator)
		? TRANSLATOR_URLS[translator as Translator]
		: undefined;
	const wrong = url !== "" && !isTranslatorUrl(url);
	return (
		<>
			<SettingRow
				previewId="search-translate"
				label={t("platform6b.rows.search-translate.title")}
				desc={t("platform6b.rows.search-translate.desc")}
			>
				<StoredSelect
					name={TRANSLATOR_KEY}
					options={TRANSLATORS}
					label={(one) =>
						one === "off" ? t("platform6b.choices.translateOff") : TRANSLATOR_NAMES[one]
					}
				/>
			</SettingRow>
			{usual && (
				<SettingRow
					previewId="search-translate-url"
					label={t("platform6b.rows.search-translate-url.title")}
					desc={t("platform6b.rows.search-translate-url.desc")}
				>
					<Field
						label={t("platform6b.rows.search-translate-url.title")}
						value={url}
						placeholder={usual}
						invalid={wrong}
						onSave={(next) => void setSettingValue(TRANSLATOR_URL_KEY, next)}
					/>
				</SettingRow>
			)}
			{usual && wrong && (
				<p className="setting-warning" role="alert">
					{t("platform6b.tools.urlInvalid")}
				</p>
			)}
			{translator === "deepl" && (
				<SettingRow
					previewId="search-translate-key"
					label={t("platform6b.rows.search-translate-key.title")}
					desc={t("platform6b.rows.search-translate-key.desc")}
				>
					<Field
						secret
						label={t("platform6b.rows.search-translate-key.title")}
						value={secret}
						placeholder={t("platform6b.tools.keyPlaceholder")}
						onSave={(next) => {
							if (next) localStorage.setItem(TRANSLATOR_SECRET, next);
							else localStorage.removeItem(TRANSLATOR_SECRET);
							setSecret(next);
						}}
					/>
				</SettingRow>
			)}
		</>
	);
}

function ScriptsRow() {
	const { busy, run, note } = useJob();
	return (
		<>
			<SettingRow
				previewId="scripts"
				icon={FileTerminal}
				label={t("platform6b.rows.scripts.title")}
				desc={t("platform6b.rows.scripts.desc")}
			>
				<button
					type="button"
					className="settings-button"
					disabled={busy}
					onClick={() =>
						void run("platform6b.tools.scriptsFailed", () => invoke<void>("open_scripts_folder"))
					}
				>
					{t("platform6b.tools.openScripts")}
				</button>
				<StoredSwitch name={SCRIPTS_KEY} />
			</SettingRow>
			{note}
		</>
	);
}

interface OpenApiInfo {
	enabled: boolean;
	port: number;
	token_path: string;
}

const API_KEY = "bloom-open-api-enabled";
const API_GUIDE = `${REPO_URL}/blob/plus/docs/LIVE_ACTIVITIES_API.md`;

/** Where the door is and where its key is kept. The key itself is never shown. */
function OpenApiRow() {
	const on = useStoredOn(API_KEY);
	const [info, setInfo] = useState<OpenApiInfo | "failed" | null>(null);
	const { busy, run, note } = useJob();
	useEffect(() => {
		setInfo(null);
		if (!on) return;
		let wanted = true;
		let timer = 0;
		// Just turned on, the setting may still be on its way to the backend.
		const ask = async (left: number) => {
			const found = await invoke<OpenApiInfo | null>("get_open_api_info").catch(() => null);
			if (!wanted) return;
			if (found?.enabled) setInfo(found);
			else if (left) timer = window.setTimeout(() => void ask(left - 1), 400);
			else setInfo("failed");
		};
		void ask(5);
		return () => {
			wanted = false;
			window.clearTimeout(timer);
		};
	}, [on]);
	const open = info !== null && info !== "failed";
	return (
		<SettingRow
			previewId="open-api"
			icon={Plug}
			label={t("platform6b.rows.open-api.title")}
			desc={t("platform6b.rows.open-api.desc")}
			on={on}
			more={
				<>
					{open ? (
						<>
							<p className="setting-note" role="status">
								{t("platform6b.tools.apiAt", { address: `http://127.0.0.1:${info.port}` })}
							</p>
							<p className="setting-note">
								{t("platform6b.tools.apiToken", { path: info.token_path })}
							</p>
						</>
					) : (
						<p
							className={info ? "setting-warning" : "setting-note"}
							role={info ? "alert" : "status"}
						>
							{t(info ? "platform6b.tools.apiFailed" : "platform6b.tools.apiStarting")}
						</p>
					)}
					<div className="setting-block">
						<button
							type="button"
							className="settings-button"
							disabled={busy || !open}
							onClick={() =>
								void run("platform6b.tools.rotateFailed", async () => {
									await invoke("rotate_open_api_token");
									return t("platform6b.tools.rotated");
								})
							}
						>
							{t("platform6b.tools.rotate")}
						</button>
						<button
							type="button"
							className="settings-button"
							onClick={() => void openUrl(API_GUIDE).catch(console.error)}
						>
							{t("platform6b.tools.docs")}
						</button>
					</div>
					{note}
				</>
			}
		>
			<StoredSwitch name={API_KEY} />
		</SettingRow>
	);
}

const CommunityHub = lazy(() => import("./CommunityHub"));

function CommunityRow() {
	const [open, setOpen] = useState(false);
	return (
		<>
			<SettingRow
				previewId="community-hub"
				icon={Store}
				label={t("platform6b.rows.community-hub.title")}
				desc={t("platform6b.rows.community-hub.desc")}
			>
				<button
					type="button"
					className="settings-button"
					aria-expanded={open}
					onClick={() => setOpen(!open)}
				>
					{t(open ? "platform6b.hub.close" : "platform6b.hub.browse")}
				</button>
			</SettingRow>
			{open && (
				<Suspense fallback={null}>
					<CommunityHub />
				</Suspense>
			)}
		</>
	);
}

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
							<EverythingRow disabled={!settings.searchFiles} />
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
							<TranslatorRows />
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
				<>
					<h2 className="setting-group-label">{t("platform6b.groups.open")}</h2>
					<div className="setting-group">
						<ScriptsRow />
						<OpenApiRow />
						<CommunityRow />
					</div>
				</>
			)}

			{!view?.short && (
				<AgentIntegrations
					enabled={settings.agentAlertsEnabled}
					onToggle={settings.toggleAgentAlerts}
				/>
			)}
		</>
	);
});
