import { useEffect, useId, useState, type KeyboardEvent } from "react";
import {
	Activity,
	Archive,
	Calendar,
	Camera,
	ClipboardList,
	Clock,
	CloudSun,
	Download,
	Eye,
	Headphones,
	MapPin,
	Mic,
	MicVocal,
	MousePointerClick,
	Music,
	Search,
	SlidersHorizontal,
	Sparkles,
	StickyNote,
	Sunrise,
	SunSnow,
	Thermometer,
	X
} from "lucide-react";
import { StatusWidgetConfig } from "../components/StatusWidgetConfig";
import { t, useTranslation } from "../i18n";
import { isImeComposing } from "../ime";
import { isSearchUrl } from "../search/sources";
import { hotkeyClash } from "../searchHotkey";
import { ControlButtons } from "./ControlButtons";
import { HotkeyPicker } from "./HotkeyPicker";
import { EdgeDelayRange, ModeSegments, Segments, Switch } from "./controls";
import { DisplayRows } from "./DisplayRows";
import { SettingRow } from "./SettingRow";
import { MAX_CONTROL_BUTTONS, SEARCH_ENGINES } from "./types";
import type { NotchPanelChoice, useSettings } from "./useSettings";

type Settings = ReturnType<typeof useSettings>;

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

const GLOW_LABEL_KEYS = {
	album: "settings.notch.glowAlbum",
	accent: "settings.notch.glowAccent",
	wallpaper: "settings.notch.glowWallpaper",
	red: "settings.notch.glowRed",
	orange: "settings.notch.glowOrange",
	pink: "settings.notch.glowPink",
	purple: "settings.notch.glowPurple",
	blue: "settings.notch.glowBlue",
	green: "settings.notch.glowGreen",
	white: "settings.notch.glowWhite"
};

/** City by name, with the matches below it. Empty is the one of the internet connection. */
function CityField({ settings }: { settings: Settings }) {
	const { cityName, citySearchResults: cities } = settings;
	const listId = useId();
	const [active, setActive] = useState(0);
	useEffect(() => setActive(0), [cities]);
	const open = settings.showCityDropdown && cities.length > 0;

	const onKeyDown = (e: KeyboardEvent) => {
		if (!open || isImeComposing(e)) return;
		if (e.key === "ArrowDown") setActive((active + 1) % cities.length);
		else if (e.key === "ArrowUp") setActive((active - 1 + cities.length) % cities.length);
		else if (e.key === "Enter") void settings.selectCity(cities[active]);
		else if (e.key === "Escape") settings.setShowCityDropdown(false);
		else return;
		e.preventDefault();
	};

	return (
		<div className="city-field">
			<input
				type="text"
				className="settings-input"
				role="combobox"
				aria-expanded={open}
				aria-controls={listId}
				aria-activedescendant={open ? `${listId}-${active}` : undefined}
				autoComplete="off"
				spellCheck={false}
				placeholder={t("settings.plus.weather.auto")}
				value={cityName}
				onChange={(e) => settings.setCityName(e.target.value)}
				onKeyDown={onKeyDown}
				onBlur={settings.cancelCitySearch}
			/>
			{cityName && (
				<button
					type="button"
					className="city-clear-btn"
					aria-label={t("settings.notch.cityClear")}
					title={t("settings.notch.cityClear")}
					onClick={() => void settings.handleCityClear()}
				>
					<X size={12} strokeWidth={2.25} aria-hidden="true" />
				</button>
			)}
			{open && (
				<ul className="city-dropdown" id={listId} role="listbox">
					{cities.map((city, i) => (
						<li
							key={`${city.name}-${city.latitude}`}
							id={`${listId}-${i}`}
							role="option"
							aria-selected={i === active}
							onPointerMove={() => setActive(i)}
							// Before the field loses focus, which would close the list.
							onMouseDown={(e) => {
								e.preventDefault();
								void settings.selectCity(city);
							}}
						>
							<span className="city-dropdown-name">{city.name}</span>
							<span className="city-dropdown-country">{city.country}</span>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}

export function NotchTab({ settings }: { settings: Settings }) {
	useTranslation();
	const { notchMode, statusWidgets, enabledPanelCount } = settings;
	/** The Island's panels, in the order it goes through them. */
	const panels: { panel: NotchPanelChoice; label: string; on: boolean }[] = [
		{ panel: "calendar", label: t("preview.panels.calendar"), on: settings.calendarEnabled },
		{
			panel: "command-center",
			label: t("preview.panels.command-center"),
			on: settings.controlsPanelEnabled
		},
		{ panel: "weather", label: t("preview.panels.weather"), on: settings.notchWeatherEnabled },
		{ panel: "system", label: t("preview.panels.system"), on: settings.systemPanelEnabled },
		{ panel: "devices", label: t("preview.panels.devices"), on: settings.devicesPanelEnabled },
		{ panel: "notes", label: t("preview.panels.notes"), on: settings.notesPanelEnabled },
		{ panel: "clipboard", label: t("preview.panels.clipboard"), on: settings.clipboardPanelEnabled }
	];
	const defaultPanel = panels.find(({ panel, on }) => on && panel === settings.notchDefaultPanel);
	// The Island needs at least one panel, so the last one stays on.
	const lastOne = (on: boolean) =>
		on && enabledPanelCount <= 1
			? { disabled: true, title: t("ui.notchTab.atLeastOnePanel") }
			: undefined;
	const widgets = [...statusWidgets.left, ...statusWidgets.right];
	const clash = hotkeyClash(settings.searchHotkey);
	const widgetNames = widgets
		.filter((id) => id !== "weather" || settings.weatherEnabled)
		.map((id) => t(`settings.widgets.${id}`));

	return (
		<>
			<div className="setting-group">
				<SettingRow
					previewId="notch-behavior"
					icon={Eye}
					label={t("settings.notch.behavior")}
					desc={t(`settings.plus.modes.island.${notchMode}`)}
					on={notchMode !== "fixed"}
					more={
						<SettingRow
							previewId="peek-delay"
							label={t("settings.notch.peekDelay")}
							desc={t("settings.plus.peekDelayDesc")}
						>
							<EdgeDelayRange
								value={settings.notchEdgeDelay}
								onChange={settings.handleNotchEdgeDelayChange}
							/>
						</SettingRow>
					}
				>
					<ModeSegments value={notchMode} onChange={settings.setNotchModeValue} />
				</SettingRow>
				<DisplayRows kind="notch" settings={settings} />
				<SettingRow
					previewId="default-panel"
					icon={MousePointerClick}
					label={t("settings.plus.opening.title")}
					desc={t("settings.plus.opening.desc")}
				>
					<select
						className="settings-select"
						value={
							settings.notchRememberPanel
								? "last"
								: (defaultPanel ?? panels.find(({ on }) => on))?.panel
						}
						onChange={(e) =>
							settings.changeNotchOpening(e.target.value as NotchPanelChoice | "last")
						}
					>
						<option value="last">{t("settings.plus.opening.last")}</option>
						{panels.map(({ panel, label, on }) => (
							<option key={panel} value={panel} disabled={!on}>
								{label}
							</option>
						))}
					</select>
				</SettingRow>
				<SettingRow
					previewId="status-widgets"
					icon={Clock}
					label={t("settings.plus.widgets.title")}
					desc={widgetNames.join(", ") || t("settings.plus.widgets.none")}
					more={
						<>
							<StatusWidgetConfig value={statusWidgets} onChange={settings.handleWidgetsChange} />
							<SettingRow
								previewId="status-always"
								label={t("settings.plus.widgets.always")}
								desc={t("settings.plus.widgets.alwaysDesc")}
							>
								<Switch checked={settings.statusAlways} onChange={settings.toggleStatusAlways} />
							</SettingRow>
						</>
					}
				/>
				<SettingRow
					previewId="privacy-dot"
					icon={Mic}
					label={t("settings.plus.privacy.title")}
					desc={t("settings.plus.privacy.desc")}
				>
					<Switch checked={settings.privacyIndicator} onChange={settings.togglePrivacyIndicator} />
				</SettingRow>
			</div>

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
							<SettingRow
								previewId="search-files"
								label={t("settings.plus.search.files")}
								desc={t("settings.plus.search.filesDesc")}
							>
								<Switch checked={settings.searchFiles} onChange={settings.toggleSearchFiles} />
							</SettingRow>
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

			<h2 className="setting-group-label">{t("ui.notchTab.panels")}</h2>
			<div className="setting-group">
				<SettingRow
					previewId="calendar-timer"
					icon={Calendar}
					label={t("settings.notch.calendar")}
					desc={t("settings.notch.calendarDesc")}
					on={settings.calendarEnabled}
					more={
						<>
							<SettingRow
								previewId="reminders"
								label={t("settings.plus.reminders.title")}
								desc={t("settings.plus.reminders.desc")}
							>
								<Switch checked={settings.remindersEnabled} onChange={settings.toggleReminders} />
							</SettingRow>
							<SettingRow
								previewId="notch-timer"
								label={t("settings.notch.timer")}
								desc={t("settings.notch.timerDesc")}
							>
								<Switch checked={settings.notchTimerEnabled} onChange={settings.toggleNotchTimer} />
							</SettingRow>
							<SettingRow
								previewId="timer-sound"
								label={t("settings.notch.timerSound")}
								desc={t("settings.notch.timerSoundDesc")}
							>
								<Switch
									checked={settings.timerSoundEnabled}
									disabled={!settings.remindersEnabled && !settings.notchTimerEnabled}
									onChange={settings.toggleTimerSound}
								/>
							</SettingRow>
							<SettingRow
								previewId="monday-first-calendar"
								label={t("ui.notchTab.mondayFirstCalendar")}
							>
								<Switch
									checked={settings.calendarMondayFirst}
									onChange={settings.toggleCalendarMondayFirst}
								/>
							</SettingRow>
						</>
					}
				>
					<Switch
						checked={settings.calendarEnabled}
						onChange={settings.toggleCalendar}
						{...lastOne(settings.calendarEnabled)}
					/>
				</SettingRow>
				<SettingRow
					previewId="day-greeting"
					icon={Sunrise}
					label={t("settings.plus.day.title")}
					desc={t("settings.plus.day.desc")}
				>
					<Switch checked={settings.dayGreeting} onChange={settings.toggleDayGreeting} />
				</SettingRow>
				<SettingRow
					previewId="command-center"
					icon={SlidersHorizontal}
					label={t("ui.notchTab.commandCenter")}
					desc={t("ui.notchTab.quickTogglesWiFiAndBluetooth")}
					on={settings.controlsPanelEnabled}
					more={
						<>
							<SettingRow
								previewId="control-buttons"
								label={t("settings.plus.controls.title")}
								desc={t("settings.plus.controls.desc", { max: MAX_CONTROL_BUTTONS })}
							/>
							<ControlButtons
								value={settings.controlButtons}
								onChange={settings.changeControlButtons}
							/>
						</>
					}
				>
					<Switch
						checked={settings.controlsPanelEnabled}
						onChange={settings.toggleControlsPanel}
						{...lastOne(settings.controlsPanelEnabled)}
					/>
				</SettingRow>
				<SettingRow
					previewId="system-panel"
					icon={Activity}
					label={t("ui.notchTab.system")}
					desc={t("ui.notchTab.systemPanelDesc")}
				>
					<Switch
						checked={settings.systemPanelEnabled}
						onChange={settings.toggleSystemPanel}
						{...lastOne(settings.systemPanelEnabled)}
					/>
				</SettingRow>
				<SettingRow
					previewId="connected-devices"
					icon={Headphones}
					label={t("ui.notchTab.connectedDevices")}
					desc={t("ui.notchTab.batteriesAndAudioOfYourConnectedDevices")}
				>
					<Switch
						checked={settings.devicesPanelEnabled}
						onChange={settings.toggleDevicesPanel}
						{...lastOne(settings.devicesPanelEnabled)}
					/>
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

			<h2 className="setting-group-label">{t("ui.dockExtras.music")}</h2>
			<div className="setting-group">
				<SettingRow
					previewId="music-mode"
					icon={Music}
					label={t("settings.notch.music")}
					desc={t("settings.notch.musicDesc")}
					on={settings.musicModeEnabled}
					more={
						<>
							<SettingRow
								previewId="media-layout"
								label={t("settings.notch.mediaLayout")}
								desc={t(`settings.plus.mediaLayout.${settings.mediaLayout}`)}
							>
								<Segments
									value={settings.mediaLayout}
									options={[
										{ value: "classic", label: t("common.mediaLayout.classic") },
										{ value: "compact", label: t("common.mediaLayout.compact") }
									]}
									onChange={settings.toggleMediaLayout}
								/>
							</SettingRow>
							<SettingRow
								previewId="compact-mode"
								label={t("settings.notch.compact")}
								desc={t("settings.notch.compactDesc")}
							>
								<Switch
									checked={settings.musicCompactNotch}
									onChange={settings.toggleMusicCompactNotch}
								/>
							</SettingRow>
							<SettingRow
								previewId="visualizer"
								label={t("settings.notch.visualizer")}
								desc={t("settings.notch.visualizerDesc")}
							>
								<Switch
									checked={settings.mediaVisualizerEnabled}
									onChange={settings.toggleVisualizer}
								/>
							</SettingRow>
						</>
					}
				>
					<Switch checked={settings.musicModeEnabled} onChange={settings.toggleMusicMode} />
				</SettingRow>
				<SettingRow
					previewId="synced-lyrics"
					icon={MicVocal}
					label={t("settings.plus.lyrics.title")}
					desc={t("settings.plus.lyrics.desc")}
				>
					<Switch
						checked={settings.lyricsEnabled}
						disabled={!settings.musicModeEnabled}
						onChange={settings.toggleLyrics}
					/>
				</SettingRow>
				<SettingRow
					previewId="ambient-glow"
					icon={Sparkles}
					label={t("settings.notch.glow")}
					desc={t("settings.notch.glowDesc")}
					on={settings.glowEnabled}
					more={
						<>
							<SettingRow previewId="glow-color" label={t("settings.plus.glow.color")}>
								<select
									className="settings-select"
									value={settings.notchGlow}
									onChange={(e) => settings.changeNotchGlow(e.target.value)}
								>
									{Object.entries(GLOW_LABEL_KEYS).map(([glow, key]) => (
										<option key={glow} value={glow}>
											{t(key)}
										</option>
									))}
								</select>
							</SettingRow>
							<SettingRow
								previewId="glow-reactive"
								label={t("settings.notch.glowReactive")}
								desc={t("settings.notch.glowReactiveDesc")}
							>
								<Switch
									checked={settings.notchGlowReactive}
									onChange={settings.toggleNotchGlowReactive}
								/>
							</SettingRow>
							<SettingRow
								previewId="glow-always"
								label={t("settings.notch.glowAlways")}
								desc={t(
									settings.notchGlow === "album"
										? "settings.plus.glow.needsColor"
										: "settings.notch.glowAlwaysDesc"
								)}
							>
								<Switch
									checked={settings.notchGlowAlways && settings.notchGlow !== "album"}
									disabled={settings.notchGlow === "album"}
									onChange={settings.toggleNotchGlowAlways}
								/>
							</SettingRow>
							<SettingRow
								previewId="compact-glow"
								label={t("settings.notch.compactGlow")}
								desc={t("settings.notch.compactGlowDesc")}
							>
								<Switch
									checked={settings.mediaCompactGlowEnabled}
									onChange={settings.toggleCompactGlow}
								/>
							</SettingRow>
						</>
					}
				>
					<Switch checked={settings.glowEnabled} onChange={settings.toggleAmbience} />
				</SettingRow>
			</div>

			<h2 className="setting-group-label">{t("settings.groups.weather")}</h2>
			<div className="setting-group">
				<SettingRow
					previewId="weather-status"
					icon={Thermometer}
					label={t("settings.notch.weather")}
					desc={
						settings.weatherEnabled && !widgets.includes("weather")
							? t("settings.plus.weather.placeIt")
							: undefined
					}
				>
					<Switch checked={settings.weatherEnabled} onChange={settings.toggleWeather} />
				</SettingRow>
				<SettingRow
					previewId="notch-weather-panel"
					icon={CloudSun}
					label={t("settings.plus.weather.panel")}
					desc={t("settings.plus.weather.desc")}
				>
					<Switch
						checked={settings.notchWeatherEnabled}
						onChange={settings.toggleNotchWeather}
						{...lastOne(settings.notchWeatherEnabled)}
					/>
				</SettingRow>
				<SettingRow
					previewId="weather-city"
					icon={MapPin}
					label={t("settings.plus.weather.city")}
					desc={t(
						settings.cityName ? "settings.plus.weather.cityDesc" : "settings.plus.weather.autoDesc"
					)}
				>
					<CityField settings={settings} />
				</SettingRow>
				<SettingRow previewId="weather-unit" icon={SunSnow} label={t("settings.plus.weather.unit")}>
					<Segments
						value={settings.tempUnitFahrenheit ? "f" : "c"}
						options={[
							{ value: "c", label: "°C" },
							{ value: "f", label: "°F" }
						]}
						onChange={settings.toggleTempUnit}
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
		</>
	);
}
