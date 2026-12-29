import { memo, useEffect, useId, useState, type KeyboardEvent } from "react";
import {
	Activity,
	Bell,
	Calendar,
	Clock,
	CloudSun,
	Eye,
	Headphones,
	LocateFixed,
	MapPin,
	Mic,
	MicVocal,
	MousePointerClick,
	Mouse,
	Music,
	SlidersHorizontal,
	Sparkles,
	Sunrise,
	SunSnow,
	Wind,
	WifiOff,
	X
} from "lucide-react";
import { StatusWidgetConfig } from "../components/StatusWidgetConfig";
import { findMyCity, useIpCity } from "../hooks/useWeather";
import { NOTICES, type NoticeId } from "../focusMode";
import { WIND_LABELS } from "../regional";
import { t, useTranslation } from "../i18n";
import { isImeComposing } from "../ime";
import { ControlButtons } from "./ControlButtons";
import { EdgeDelayRange, lastPanel, ModeSegments, Segments, Switch } from "./controls";
import { DisplayRows } from "./DisplayRows";
import { SettingRow } from "./SettingRow";
import { MAX_CONTROL_BUTTONS } from "./types";
import type { ExtraKey, NotchPanelChoice, useSettings } from "./useSettings";

type Settings = ReturnType<typeof useSettings>;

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

/** City by name, with the matches below it. */
function CityField({ settings }: { settings: Settings }) {
	const { cityName, citySearch, citySearchResults: cities } = settings;
	const ipCity = useIpCity();
	const listId = useId();
	const [active, setActive] = useState(0);
	useEffect(() => setActive(0), [cities]);
	const open = settings.showCityDropdown && cities.length > 0;

	const onKeyDown = (e: KeyboardEvent) => {
		if (isImeComposing(e)) return;
		if (!open) {
			if (e.key === "ArrowDown") settings.setShowCityDropdown(true);
			else if (e.key === "Escape" && citySearch !== "idle") settings.cancelCitySearch();
			else return;
		} else if (e.key === "ArrowDown") setActive((active + 1) % cities.length);
		else if (e.key === "ArrowUp") setActive((active - 1 + cities.length) % cities.length);
		else if (e.key === "Enter") void settings.selectCity(cities[active]);
		else if (e.key === "Escape") settings.setShowCityDropdown(false);
		else return;
		e.preventDefault();
	};

	const hint = {
		idle: "",
		searching: t("settings.plus.weather.searching"),
		found: open ? "" : t("settings.plus.weather.pick"),
		empty: t("settings.plus.weather.none"),
		offline: t("settings.plus.weather.offline")
	}[citySearch];

	return (
		<div className="city-field">
			<div className="city-box">
				<input
					type="text"
					className="settings-input"
					role="combobox"
					aria-expanded={open}
					aria-controls={listId}
					aria-activedescendant={open ? `${listId}-${active}` : undefined}
					autoComplete="off"
					spellCheck={false}
					placeholder={
						ipCity
							? t("settings.plus.weather.byConnection", { city: ipCity })
							: t("settings.plus.weather.type")
					}
					value={cityName}
					onChange={(e) => settings.setCityName(e.target.value)}
					onKeyDown={onKeyDown}
					onFocus={() => settings.setShowCityDropdown(true)}
					onBlur={settings.leaveCityField}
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
			<small role="status">{hint}</small>
		</div>
	);
}

/** The city of the internet connection: only when it is asked for. */
function MyCityRow() {
	const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
	const find = () => {
		setState("busy");
		void findMyCity()
			.catch(() => null)
			.then((place) => setState(place ? "idle" : "failed"));
	};
	return (
		<SettingRow
			previewId="weather-my-city"
			icon={LocateFixed}
			label={t("settings.plus.weather.find")}
			desc={t(
				state === "failed" ? "settings.plus.weather.findFailed" : "settings.plus.weather.findDesc"
			)}
		>
			<button type="button" className="settings-button" disabled={state === "busy"} onClick={find}>
				{t(state === "busy" ? "settings.plus.about.checking" : "settings.plus.about.checkAction")}
			</button>
		</SettingRow>
	);
}

/** Every notice the Island shows by itself, and its switch. */
function Notices({ settings }: { settings: Settings }) {
	// Those that already had a row elsewhere share its field, so both switches agree.
	const own: Partial<Record<NoticeId, readonly [boolean, () => void]>> = {
		update: [settings.showUpdateIndicator, settings.toggleUpdateIndicator],
		agents: [settings.agentAlertsEnabled, settings.toggleAgentAlerts],
		transfers: [settings.notchTransfersEnabled, settings.toggleNotchTransfers],
		captures: [settings.capturesEnabled, settings.toggleCaptures],
		greeting: [settings.dayGreeting, settings.toggleDayGreeting]
	};
	return (
		<SettingRow
			previewId="notices"
			icon={Bell}
			label={t("settings.notch.notices")}
			desc={t("settings.notch.noticesDesc")}
			more={
				<>
					{NOTICES.map((notice) => {
						const [checked, toggle] = own[notice.id] ?? [
							settings.extras[notice.key as ExtraKey] === "true",
							() => settings.toggleExtra(notice.key as ExtraKey)
						];
						return (
							<SettingRow key={notice.id} label={t(`notices.${notice.id}`)}>
								<Switch checked={checked} onChange={toggle} />
							</SettingRow>
						);
					})}
					<p className="setting-note">{t("settings.notch.noticesNote")}</p>
				</>
			}
		/>
	);
}

export const NotchTab = memo(function NotchTab({ settings }: { settings: Settings }) {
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
	const lastOne = (on: boolean) => lastPanel(on, enabledPanelCount);
	const widgets = [...statusWidgets.left, ...statusWidgets.right];
	const widgetNames = widgets.map((id) => t(`settings.widgets.${id}`));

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
					previewId="notch-wheel"
					icon={Mouse}
					label={t("settings.notch.wheel")}
					desc={t("settings.notch.wheelDesc")}
				>
					<Segments
						value={settings.extras["bloom-notch-wheel-mode"]}
						options={[
							{ value: "panels", label: t("settings.notch.wheelPanels") },
							{ value: "volume", label: t("settings.notch.wheelVolume") }
						]}
						onChange={(mode) => void settings.setExtra("bloom-notch-wheel-mode", mode)}
					/>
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
				<SettingRow
					previewId="offline-badge"
					icon={WifiOff}
					label={t("settings.notch.offlineBadge")}
					desc={t("settings.notch.offlineBadgeDesc")}
				>
					<Switch
						checked={settings.extras["bloom-notch-offline-badge"] === "true"}
						onChange={() => settings.toggleExtra("bloom-notch-offline-badge")}
					/>
				</SettingRow>
				<Notices settings={settings} />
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
					desc={t("settings.plus.weather.cityFor")}
				>
					<CityField settings={settings} />
				</SettingRow>
				<MyCityRow />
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
				<SettingRow previewId="weather-wind" icon={Wind} label={t("settings.plus.weather.wind")}>
					<select
						className="settings-select"
						value={settings.extras["bloom-weather-wind-unit"]}
						onChange={(e) => void settings.setExtra("bloom-weather-wind-unit", e.target.value)}
					>
						<option value="auto">{t("settings.plus.weather.windAuto")}</option>
						{Object.entries(WIND_LABELS).map(([unit, label]) => (
							<option key={unit} value={unit}>
								{label}
							</option>
						))}
					</select>
				</SettingRow>
			</div>
		</>
	);
});
