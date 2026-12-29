import { memo, useEffect, useId, useState, type FormEvent, type KeyboardEvent } from "react";
import {
	Activity,
	AudioLines,
	Bell,
	Bot,
	Calendar,
	Clock,
	Clock10,
	CloudRain,
	CloudSun,
	Download,
	Eye,
	FileCog,
	Gamepad2,
	Grid3x3,
	Headphones,
	Image as Picture,
	LayoutPanelTop,
	LocateFixed,
	MapPin,
	MessageSquare,
	Mic,
	MicVocal,
	MoonStar,
	Mouse,
	MousePointerClick,
	MoveHorizontal,
	Music,
	PanelTop,
	Phone,
	RectangleHorizontal,
	ScrollText,
	SlidersHorizontal,
	Sparkles,
	Sunrise,
	SunSnow,
	Vibrate,
	Video,
	Webcam,
	WifiOff,
	Wind,
	X
} from "lucide-react";
import { isCardId } from "../bloomCardSchema";
import { CLOCK_FACE_KEY, CLOCK_FACES, ClockFace, parseClockFace } from "../components/ClockFace";
import { VISUALIZER_KEY, VISUALIZERS } from "../components/MusicVisualizer";
import { StatusWidgetConfig } from "../components/StatusWidgetConfig";
import { setSettingValue, setSettingValues } from "../hooks/useSettingStore";
import { findMyCity, useIpCity } from "../hooks/useWeather";
import { NOTICES, type NoticeId } from "../focusMode";
import { WIND_LABELS } from "../regional";
import { t, tCount, useTranslation } from "../i18n";
import { isImeComposing } from "../ime";
import {
	MAX_WIDGETS,
	PANEL_WIDGETS,
	parseWidgets,
	pinWidget,
	saveWidgets,
	unpinWidget,
	WIDGETS_KEY,
	type DesktopWidgetPlacement,
	type WidgetKind
} from "../Widgets.layout";
import { CALENDARS } from "../worldClocks";
import { CalendarSources } from "./CalendarSources";
import { ControlButtons } from "./ControlButtons";
import { EdgeDelayRange, lastPanel, ModeSegments, Segments, Switch } from "./controls";
import { DisplayRows } from "./DisplayRows";
import { PrivacyIgnored } from "./PrivacyIgnored";
import { SettingRow } from "./SettingRow";
import {
	OwnRow,
	StoredRange,
	StoredSegments,
	StoredSelect,
	StoredSwitch,
	Tiles,
	useJob,
	useStored,
	useStoredOn
} from "./storeControls";
import { MAX_CONTROL_BUTTONS } from "./types";
import type { ExtraKey, NotchPanelChoice, useSettings } from "./useSettings";

type Settings = ReturnType<typeof useSettings>;

/** What rests on the desktop: the panels of the Island, and the cards of other programs. */
function DesktopWidgetsRow() {
	const widgets = parseWidgets(useStored(WIDGETS_KEY));
	const { busy, run, note } = useJob();
	const [cardId, setCardId] = useState("");
	const full = widgets.length >= MAX_WIDGETS;
	const save = (next: DesktopWidgetPlacement[]) =>
		run("platform6b.widgets.failed", () => saveWidgets(next));
	const pin = (kind: WidgetKind, card?: string) =>
		save(pinWidget(widgets, kind, { width: screen.availWidth, height: screen.availHeight }, card));
	const addCard = (e: FormEvent) => {
		e.preventDefault();
		void pin("card", cardId.trim()).then(() => setCardId(""));
	};
	return (
		<SettingRow
			previewId="desktop-widgets"
			icon={LayoutPanelTop}
			label={t("platform6b.rows.desktop-widgets.title")}
			desc={
				widgets.length
					? tCount("platform6b.widgets.count", widgets.length)
					: t("platform6b.rows.desktop-widgets.desc")
			}
			more={
				<>
					{PANEL_WIDGETS.map((kind) => {
						const on = widgets.some((one) => one.id === kind);
						return (
							<SettingRow key={kind} label={t(`platform6b.widgets.kind.${kind}`)}>
								<Switch
									checked={on}
									disabled={busy || (full && !on)}
									onChange={() => void (on ? save(unpinWidget(widgets, kind)) : pin(kind))}
								/>
							</SettingRow>
						);
					})}
					{widgets.map(({ id, card_id }) => {
						if (!card_id) return null;
						const name = t("platform6b.widgets.card", { id: card_id });
						return (
							<div key={id} className="setting-block">
								<div className="extra-folder-row">
									<span className="extra-folder-name">{name}</span>
									<button
										type="button"
										className="extra-folder-remove"
										disabled={busy}
										aria-label={t("platform6b.widgets.remove", { name })}
										title={t("platform6b.widgets.remove", { name })}
										onClick={() => void save(unpinWidget(widgets, id))}
									>
										<X size={14} strokeWidth={2} aria-hidden="true" />
									</button>
								</div>
							</div>
						);
					})}
					<form className="setting-block" onSubmit={addCard}>
						<input
							type="text"
							className="settings-input"
							autoComplete="off"
							spellCheck={false}
							placeholder={t("platform6b.widgets.addCard")}
							aria-label={t("platform6b.widgets.addCard")}
							value={cardId}
							onChange={(e) => setCardId(e.target.value)}
						/>
						<button
							type="submit"
							className="settings-button"
							disabled={busy || full || !isCardId(cardId.trim())}
						>
							{t("platform6b.widgets.add")}
						</button>
					</form>
					<p className="setting-note">{t("platform6b.widgets.cardHint")}</p>
					{note}
				</>
			}
		>
			{widgets.length > 0 && (
				<button
					type="button"
					className="settings-button"
					disabled={busy}
					onClick={() => void save([])}
				>
					{t("platform6b.widgets.clear")}
				</button>
			)}
		</SettingRow>
	);
}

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

const PLACES = ["left", "center", "right"] as const;
const placeName = (place: string) =>
	t(place === "center" ? "settings5b.choices.center" : `common.${place}`);

const SAMPLE_TIME = new Date(2024, 0, 1, 10, 10);

function ClockFaceRow({ hour24 }: { hour24: boolean }) {
	const face = parseClockFace(useStored(CLOCK_FACE_KEY));
	const nameOf = (one: string) => t(`surfaces4c.clock.face.${one}`);
	return (
		<OwnRow
			previewId="clock-face"
			icon={Clock10}
			desc={nameOf(face)}
			more={
				<Tiles
					label={t("settings5b.rows.clock-face.title")}
					value={face}
					options={CLOCK_FACES}
					name={nameOf}
					sample={(one) => <ClockFace face={one} hour24={hour24} now={SAMPLE_TIME} />}
					onChange={(one) => void setSettingValue(CLOCK_FACE_KEY, one)}
				/>
			}
		/>
	);
}

/** The notices of the other programs. Windows has the last word on letting them be read. */
function AppNotificationsRow({ onToggle }: { onToggle: () => Promise<boolean> }) {
	const on = useStoredOn("bloom-notch-notifications-enabled");
	const [denied, setDenied] = useState(false);
	return (
		<>
			<OwnRow previewId="app-notifications" icon={MessageSquare}>
				<Switch checked={on} onChange={() => void onToggle().then((done) => setDenied(!done))} />
			</OwnRow>
			{denied && !on && (
				<p className="setting-warning" role="alert">
					{t("settings5b.notificationsDenied")}
				</p>
			)}
		</>
	);
}

/** The pictures live in the clipboard panel: they bring it along. */
function ClipboardImagesRow() {
	const panel = useStoredOn("bloom-notch-clipboard-enabled");
	const on = useStoredOn("bloom-clipboard-images") && panel;
	return (
		<OwnRow previewId="clipboard-images" icon={Picture}>
			<Switch
				checked={on}
				onChange={() =>
					void setSettingValues(
						on
							? { "bloom-clipboard-images": "false" }
							: {
									"bloom-notch-clipboard-enabled": "true",
									"bloom-clipboard-images": "true"
								}
					)
				}
			/>
		</OwnRow>
	);
}

function WorldClocksRow() {
	return (
		<>
			<OwnRow previewId="world-clocks">
				<StoredSwitch name="bloom-calendar-clocks-enabled" />
			</OwnRow>
			<OwnRow previewId="second-calendar">
				<StoredSelect
					name="bloom-calendar-second"
					options={["", ...CALENDARS]}
					disabled={!useStoredOn("bloom-calendar-clocks-enabled")}
					label={(one) =>
						t(one ? `islandWidgets.clocks.calendars.${one}` : "islandWidgets.clocks.none")
					}
				/>
			</OwnRow>
		</>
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
					desc={
						notchMode === "off"
							? t("settings5b.islandOff")
							: t(`settings.plus.modes.island.${notchMode}`)
					}
					on={notchMode === "smart" || notchMode === "peek"}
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
					<ModeSegments
						value={notchMode}
						off={t("settings5b.choices.off")}
						onChange={settings.setNotchModeValue}
					/>
				</SettingRow>
				{notchMode !== "off" && <DisplayRows kind="notch" settings={settings} />}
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

			<h2 className="setting-group-label">{t("settings5b.groups.place")}</h2>
			<div className="setting-group">
				<OwnRow
					previewId="island-place"
					icon={MoveHorizontal}
					more={
						<OwnRow previewId="island-offset">
							<StoredRange
								name="bloom-notch-offset-x"
								min={-400}
								max={400}
								step={5}
								text={(px) => `${px} px`}
							/>
						</OwnRow>
					}
				>
					<StoredSegments name="bloom-notch-position" options={PLACES} label={placeName} />
				</OwnRow>
				<OwnRow previewId="island-shape" icon={RectangleHorizontal}>
					<StoredSegments
						name="bloom-notch-shape"
						options={["notch", "pill"]}
						label={(shape) => t(`settings5b.choices.island.${shape}`)}
					/>
				</OwnRow>
				<OwnRow previewId="island-reserve-space" icon={PanelTop}>
					<StoredSwitch name="bloom-notch-reserve-space" disabled={notchMode !== "fixed"} />
				</OwnRow>
			</div>

			<h2 className="setting-group-label">{t("settings5b.groups.clock")}</h2>
			<div className="setting-group">
				<ClockFaceRow hour24={settings.timeFormat24h} />
				<OwnRow previewId="oled-shift" icon={Grid3x3}>
					<StoredSwitch name="bloom-oled-shift" />
				</OwnRow>
				<OwnRow previewId="oled-dim" icon={MoonStar}>
					<StoredSwitch name="bloom-oled-dim-idle" />
				</OwnRow>
			</div>

			<h2 className="setting-group-label">{t("settings5b.groups.privacy")}</h2>
			<div className="setting-group">
				<AppNotificationsRow onToggle={settings.toggleAppNotifications} />
				<OwnRow previewId="call-indicator" icon={Phone}>
					<StoredSwitch name="bloom-call-indicator" />
				</OwnRow>
				<PrivacyIgnored />
				<ClipboardImagesRow />
			</div>

			<h2 className="setting-group-label">{t("platform6b.groups.live")}</h2>
			<div className="setting-group">
				<SettingRow
					previewId="live-obs"
					icon={Video}
					label={t("platform6b.rows.live-obs.title")}
					desc={t("platform6b.rows.live-obs.desc")}
				>
					<StoredSwitch name="bloom-live-obs" />
				</SettingRow>
				<SettingRow
					previewId="live-steam"
					icon={Gamepad2}
					label={t("platform6b.rows.live-steam.title")}
					desc={t("platform6b.rows.live-steam.desc")}
				>
					<StoredSwitch name="bloom-live-steam" />
				</SettingRow>
				<SettingRow
					previewId="live-qbit"
					icon={Download}
					label={t("platform6b.rows.live-qbit.title")}
					desc={t("platform6b.rows.live-qbit.desc")}
				>
					<StoredSwitch name="bloom-live-qbit" />
				</SettingRow>
				<SettingRow
					previewId="agent-interactive"
					icon={Bot}
					label={t("platform6b.rows.agent-interactive.title")}
					desc={t("platform6b.rows.agent-interactive.desc")}
				>
					<StoredSwitch name="bloom-agent-interactive" />
				</SettingRow>
			</div>

			<h2 className="setting-group-label">{t("platform6b.groups.desktop")}</h2>
			<div className="setting-group">
				<DesktopWidgetsRow />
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
							<OwnRow previewId="next-meeting">
								<StoredSwitch name="bloom-notch-next-meeting" />
							</OwnRow>
							<CalendarSources />
							<WorldClocksRow />
							<OwnRow
								previewId="focus-garden"
								{...(settings.notchTimerEnabled
									? undefined
									: { desc: t("settings5b.gardenNeedsTimer") })}
							>
								<StoredSwitch
									name="bloom-notch-garden-enabled"
									disabled={!settings.notchTimerEnabled}
								/>
							</OwnRow>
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
							<OwnRow previewId="color-picker">
								<StoredSwitch name="bloom-control-picker" />
							</OwnRow>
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
				<OwnRow previewId="mirror" icon={Webcam}>
					<StoredSwitch name="bloom-notch-mirror-enabled" />
				</OwnRow>
				<OwnRow previewId="ambient-sound" icon={CloudRain}>
					<StoredSwitch name="bloom-notch-ambient-enabled" />
				</OwnRow>
				<OwnRow previewId="teleprompter" icon={ScrollText}>
					<StoredSwitch name="bloom-notch-prompter-enabled" />
				</OwnRow>
				<OwnRow previewId="voice-notes" icon={AudioLines}>
					<StoredSwitch name="bloom-notch-voice-enabled" />
				</OwnRow>
			</div>

			<h2 className="setting-group-label">{t("settings5b.groups.shelf")}</h2>
			<div className="setting-group">
				<OwnRow previewId="shelf-actions" icon={FileCog}>
					<StoredSwitch name="bloom-shelf-actions" />
				</OwnRow>
				<OwnRow previewId="shelf-shake" icon={Vibrate}>
					<StoredSwitch name="bloom-shelf-shake" />
				</OwnRow>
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
							<OwnRow previewId="visualizer-style">
								<StoredSelect
									name={VISUALIZER_KEY}
									options={["", ...VISUALIZERS]}
									disabled={!settings.mediaVisualizerEnabled}
									label={(one) =>
										t(one ? `surfaces4c.visualizer.${one}` : "settings5b.choices.bars")
									}
								/>
							</OwnRow>
							<OwnRow previewId="closed-media">
								<StoredSegments
									name="bloom-notch-closed-media"
									options={["cover", "title", "lyrics"]}
									label={(one) => t(`settings5b.choices.closed.${one}`)}
								/>
							</OwnRow>
							<OwnRow previewId="swipe-media">
								<StoredSwitch name="bloom-notch-swipe-media" />
							</OwnRow>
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
