import { memo, useEffect, useRef, useState, type ChangeEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
	AppWindow,
	AudioLines,
	Bell,
	BriefcaseBusiness,
	Check,
	Circle,
	Clock,
	Columns2,
	Copy,
	Eye,
	EyeOff,
	GalleryHorizontalEnd,
	History,
	Keyboard,
	Layers,
	LayoutGrid,
	LayoutPanelLeft,
	Loader,
	Maximize2,
	Minimize2,
	MousePointerClick,
	Palette,
	PanelBottom,
	PanelBottomDashed,
	PanelLeft,
	Plus,
	Rocket,
	Sparkles,
	SquareStack,
	SunDim,
	Type,
	Volume2,
	X,
	ZoomIn
} from "lucide-react";
import { getLocale, t, tCount, useTranslation } from "../i18n";
import type { AppInfo } from "../dockApps";
import { MAX_GROUP_APPS, parseGroups, type DockGroup } from "../dockGroups";
import {
	KNOWN_FOLDER_OPTIONS,
	driveLetter,
	parseEnabledFolders,
	parseCustomFolders,
	parseHiddenDrives,
	type DockExtra
} from "../dockExtras";
import { useUndoableRemoval } from "../hooks/useUndoableRemoval";
import { UndoBar } from "../components/UndoBar";
import { DOCK_SHAPES } from "../dockGeometry";
import { ACTIVE_STYLES } from "../dockIconStyle";
import { LENS_MODES } from "../dockLens";
import { formatPercent } from "../regional";
import { EdgeDelayRange, ModeSegments, Segments, Switch } from "./controls";
import { IconPack } from "./IconPack";
import { IconTonePicker } from "./IconTonePicker";
import { DisplayRows } from "./DisplayRows";
import { SettingRow } from "./SettingRow";
import { OwnRow, StoredRange, StoredSegments, StoredSelect, StoredSwitch } from "./storeControls";
import { normalizeText } from "./types";
import type { ExtraKey, useSettings } from "./useSettings";

type Settings = ReturnType<typeof useSettings>;

/** Name and apps of a group, picked from every app the user has. */
function GroupForm({
	group,
	onSave,
	onClose
}: {
	group: DockGroup | null;
	onSave: (name: string, apps: string[]) => void;
	onClose: () => void;
}) {
	const [apps, setApps] = useState<AppInfo[]>([]);
	const [loading, setLoading] = useState(true);
	const [name, setName] = useState(group?.name ?? "");
	const [search, setSearch] = useState("");
	const [selected, setSelected] = useState<string[]>(group?.apps ?? []);

	useEffect(() => {
		let cancelled = false;
		const load = (command: string) =>
			invoke<AppInfo[]>(command).catch((error) => {
				console.error(`Failed to load apps (${command}):`, error);
				return [] as AppInfo[];
			});
		Promise.all([
			load("get_installed_apps"),
			load("get_active_windows"),
			load("load_pinned_apps")
		]).then((lists) => {
			if (cancelled) return;
			const byPath = new Map<string, AppInfo>();
			for (const app of lists.flat()) {
				if (!app.path || !app.name) continue;
				const key = app.path.toLowerCase();
				if (!byPath.has(key)) byPath.set(key, app);
			}
			setApps([...byPath.values()].sort((a, b) => a.name.localeCompare(b.name, getLocale())));
			setLoading(false);
		});
		return () => {
			cancelled = true;
		};
	}, []);

	const canSave = name.trim() !== "" && selected.length > 0;
	const query = normalizeText(search.trim());
	const visible = query ? apps.filter((app) => normalizeText(app.name).includes(query)) : apps;
	const appName = (path: string) =>
		apps.find((a) => a.path.toLowerCase() === path.toLowerCase())?.name ??
		path.split(/[\\/]/).pop() ??
		path;

	const toggleApp = (path: string) =>
		setSelected((current) =>
			current.includes(path)
				? current.filter((p) => p !== path)
				: current.length < MAX_GROUP_APPS
					? [...current, path]
					: current
		);

	return (
		<form
			className="group-editor"
			onSubmit={(e) => {
				e.preventDefault();
				if (canSave) onSave(name.trim(), selected);
			}}
		>
			<input
				type="text"
				className="settings-input"
				autoFocus
				placeholder={t("settings.dock.groupName")}
				aria-label={t("settings.dock.groupName")}
				value={name}
				onChange={(e) => setName(e.target.value)}
			/>
			{selected.length > 0 && (
				<div className="group-selected-chips">
					{selected.map((path) => (
						<span key={path} className="folder-chip">
							{appName(path)}
							<button
								type="button"
								className="extra-folder-remove"
								aria-label={t("settings.dock.groupRemoveApp", { name: appName(path) })}
								onClick={() => toggleApp(path)}
							>
								<X size={12} strokeWidth={2} aria-hidden="true" />
							</button>
						</span>
					))}
				</div>
			)}
			<input
				type="text"
				className="settings-input"
				placeholder={t("settings.dock.groupSearch")}
				aria-label={t("settings.dock.groupSearch")}
				value={search}
				onChange={(e) => setSearch(e.target.value)}
			/>
			<div className="group-app-list">
				{loading || visible.length === 0 ? (
					<p className="setting-note">
						{t(loading ? "settings.dock.groupLoading" : "settings.dock.groupNoResults")}
					</p>
				) : (
					visible.map((app) => (
						<label key={app.path} className="group-app-row">
							<input
								type="checkbox"
								checked={selected.includes(app.path)}
								onChange={() => toggleApp(app.path)}
							/>
							<span className="group-app-icon">
								{app.icon ? <img src={app.icon} alt="" draggable={false} /> : app.name[0]}
							</span>
							<span className="group-app-name">{app.name}</span>
							{selected.includes(app.path) && (
								<Check size={14} strokeWidth={2.25} aria-hidden="true" />
							)}
						</label>
					))
				)}
			</div>
			<div className="group-actions">
				<button type="submit" className="settings-button" disabled={!canSave}>
					{t(group ? "settings.dock.groupSave" : "settings.dock.groupCreate")}
				</button>
				<button type="button" className="settings-button" onClick={onClose}>
					{t("settings.dock.groupCancel")}
				</button>
			</div>
		</form>
	);
}

function GroupsEditor({ settings }: { settings: Settings }) {
	const [editing, setEditing] = useState<DockGroup | "new" | null>(null);
	const { removing, remove, undo } = useUndoableRemoval(settings.handleRemoveDockGroups);
	const groups = parseGroups(settings.dockGroups).filter(({ id }) => !removing.includes(id));

	if (editing) {
		const group = editing === "new" ? null : editing;
		return (
			<GroupForm
				group={group}
				onSave={(name, apps) => {
					if (group) settings.handleUpdateDockGroup(group.id, name, apps);
					else settings.handleCreateDockGroup(name, apps);
					setEditing(null);
				}}
				onClose={() => setEditing(null)}
			/>
		);
	}
	return (
		<div className="group-editor">
			{groups.map((group) => (
				<div key={group.id} className="extra-folder-row">
					<span className="extra-folder-name">{group.name}</span>
					<span className="extra-folder-path">
						{tCount("settings.dock.groupApps", group.apps.length)}
					</span>
					<button type="button" className="settings-button" onClick={() => setEditing(group)}>
						{t("settings.dock.groupEdit")}
					</button>
					<button
						type="button"
						className="extra-folder-remove"
						title={t("settings.dock.groupDelete")}
						aria-label={`${t("settings.dock.groupDelete")}: ${group.name}`}
						onClick={() => remove(group.id)}
					>
						<X size={14} strokeWidth={2} aria-hidden="true" />
					</button>
				</div>
			))}
			<div className="group-actions">
				<button type="button" className="settings-button" onClick={() => setEditing("new")}>
					<Plus size={13} strokeWidth={2} aria-hidden="true" />
					{t("settings.dock.groupCreate")}
				</button>
			</div>
			<UndoBar count={removing.length} onUndo={undo} />
		</div>
	);
}

/** One chip per connected drive, plus hidden drives that aren't connected. */
function DrivePicker({
	hiddenDrives,
	onToggle
}: {
	hiddenDrives: string;
	onToggle: (letter: string) => void;
}) {
	const [drives, setDrives] = useState<{ letter: string; name: string }[]>([]);

	useEffect(() => {
		invoke<DockExtra[]>("get_dock_drives")
			.then((list) =>
				setDrives(
					list.flatMap((drive) => {
						const letter = driveLetter(drive);
						return letter ? [{ letter, name: drive.name }] : [];
					})
				)
			)
			.catch((error) => console.error("Failed to list drives:", error));
	}, []);

	const hidden = parseHiddenDrives(hiddenDrives);
	const disconnected = hidden
		.filter((letter) => !drives.some((drive) => drive.letter === letter))
		.map((letter) => ({ letter, name: t("settings.dock.driveNotConnected", { letter }) }));

	return (
		<Chips
			label={t("ui.dockTab.drives")}
			items={[...drives, ...disconnected].map(({ letter, name }) => ({ id: letter, label: name }))}
			isOn={(letter) => !hidden.includes(letter)}
			onToggle={onToggle}
		/>
	);
}

/** Names that light up when they are on. */
function Chips({
	label,
	items,
	isOn,
	onToggle
}: {
	label: string;
	items: readonly { id: string; label: string }[];
	isOn: (id: string) => boolean;
	onToggle: (id: string) => void;
}) {
	if (items.length === 0) return null;
	return (
		<div className="setting-block" role="group" aria-label={label}>
			{items.map((item) => (
				<button
					key={item.id}
					type="button"
					className={`folder-chip${isOn(item.id) ? " active" : ""}`}
					aria-pressed={isOn(item.id)}
					onClick={() => onToggle(item.id)}
				>
					{item.label}
				</button>
			))}
		</div>
	);
}

const START_ICON_PRESETS = [
	{ key: "default", src: "/bloom.png", labelKey: "settings.dock.iconBloom" },
	{ key: "bloom-colorful", src: "/bloom-colorful.png", labelKey: "settings.dock.iconColorful" },
	{ key: "bloom-golden", src: "/bloom-golden.png", labelKey: "settings.dock.iconGolden" },
	{ key: "bloom-biscuit", src: "/bloom-biscuit.png", labelKey: "settings.dock.iconOrange" },
	{ key: "windows", src: "/windows-11.png", labelKey: "settings.dock.iconWindows" }
];

function StartIconPicker({ value, onChange }: { value: string; onChange: (icon: string) => void }) {
	const file = useRef<HTMLInputElement>(null);
	const custom = value.startsWith("custom:") ? value.slice(7) : null;

	const upload = (e: ChangeEvent<HTMLInputElement>) => {
		const image = e.target.files?.[0];
		if (!image) return;
		const reader = new FileReader();
		reader.onload = () => onChange(`custom:${reader.result as string}`);
		reader.readAsDataURL(image);
		e.target.value = "";
	};

	return (
		<div className="start-icons" role="radiogroup">
			{START_ICON_PRESETS.map((icon) => (
				<button
					key={icon.key}
					type="button"
					role="radio"
					aria-checked={value === icon.key}
					aria-label={t(icon.labelKey)}
					title={t(icon.labelKey)}
					onClick={() => onChange(icon.key)}
				>
					<img src={icon.src} alt="" draggable={false} />
				</button>
			))}
			<button
				type="button"
				role="radio"
				aria-checked={custom !== null}
				aria-label={t("settings.dock.startIconCustom")}
				title={t("settings.dock.startIconCustom")}
				onClick={() => file.current?.click()}
			>
				{custom ? (
					<img src={custom} alt="" draggable={false} />
				) : (
					<Plus size={16} strokeWidth={2} aria-hidden="true" />
				)}
			</button>
			<input
				ref={file}
				type="file"
				accept=".png,.ico,.jpg,.jpeg,.svg,.bmp"
				hidden
				onChange={upload}
			/>
		</div>
	);
}

/** What the extras section holds: drives, the Recycle Bin and folders. */
function ExtrasOptions({ settings }: { settings: Settings }) {
	const enabledFolders = parseEnabledFolders(settings.dockExtrasFolders);
	return (
		<>
			<SettingRow
				previewId="drives"
				label={t("ui.dockTab.drives")}
				desc={t("ui.dockTab.fixedRemovableAndConnectedNetworkDrives")}
			>
				<Switch checked={settings.dockExtrasDrives} onChange={settings.toggleDockExtrasDrives} />
			</SettingRow>
			{settings.dockExtrasDrives && (
				<DrivePicker
					hiddenDrives={settings.dockExtrasHiddenDrives}
					onToggle={settings.toggleDockExtrasDrive}
				/>
			)}
			<SettingRow previewId="recycle-bin" label={t("ui.dockTab.recycleBin")}>
				<Switch
					checked={settings.dockExtrasRecycleBin}
					onChange={settings.toggleDockExtrasRecycleBin}
				/>
			</SettingRow>
			<SettingRow previewId="special-folders" label={t("ui.dockTab.specialFolders")} />
			<Chips
				label={t("ui.dockTab.specialFolders")}
				items={KNOWN_FOLDER_OPTIONS}
				isOn={(id) => enabledFolders.includes(id)}
				onToggle={settings.toggleDockExtraFolder}
			/>
			<SettingRow
				previewId="custom-folders"
				label={t("ui.dockTab.customFolders")}
				desc={t("ui.dockTab.addAnyFolderToTheExtrasSection")}
			>
				<button
					type="button"
					className="settings-button"
					onClick={() => void settings.handleAddDockExtraFolder()}
				>
					<Plus size={13} strokeWidth={2} aria-hidden="true" />
					{t("ui.dockTab.addFolder")}
				</button>
			</SettingRow>
			{parseCustomFolders(settings.dockExtrasCustomFolders).map((folder) => (
				<div key={folder.path} className="setting-block">
					<div className="extra-folder-row">
						<span className="extra-folder-name">{folder.name}</span>
						<span className="extra-folder-path">{folder.path}</span>
						<button
							type="button"
							className="extra-folder-remove"
							title={t("ui.dockTab.removeFolder")}
							aria-label={`${t("ui.dockTab.removeFolder")}: ${folder.name}`}
							onClick={() => settings.handleRemoveDockExtraFolder(folder.path)}
						>
							<X size={14} strokeWidth={2} aria-hidden="true" />
						</button>
					</div>
				</div>
			))}
			<SettingRow
				previewId="folder-stack"
				label={t("settings.dock.folderStack")}
				desc={t("settings.dock.folderStackDesc")}
			>
				<Switch checked={settings.dockFolderStack} onChange={settings.toggleDockFolderStack} />
			</SettingRow>
		</>
	);
}

const SIDES = ["left", "bottom", "right"] as const;
const LAUNCHES = [
	"spring-hop",
	"bloom-unfold",
	"ripple-ring",
	"levitate",
	"specular-flash"
] as const;

export const DockTab = memo(function DockTab({ settings }: { settings: Settings }) {
	useTranslation();
	const { dockEnabled, dockMode, dockIconStyle, dockExtrasPosition } = settings;
	const isFixed = dockMode === "fixed";
	const extra = (key: ExtraKey) => ({
		checked: settings.extras[key] === "true",
		onChange: () => settings.toggleExtra(key)
	});

	return (
		<>
			<div className="setting-group">
				<SettingRow
					previewId="bloom-dock"
					icon={PanelBottom}
					label={t("settings.dock.enabled")}
					desc={t("settings.dock.enabledDesc")}
				>
					<Switch checked={dockEnabled} onChange={settings.toggleDock} />
				</SettingRow>
				{dockEnabled && (
					<SettingRow
						previewId="behavior"
						icon={Eye}
						label={t("settings.dock.behavior")}
						desc={t(`settings.plus.modes.dock.${dockMode}`)}
						more={
							<>
								<SettingRow
									previewId="peek-delay"
									label={t("settings.notch.peekDelay")}
									desc={t("settings.plus.peekDelayDesc")}
								>
									<EdgeDelayRange
										value={settings.dockEdgeDelay}
										disabled={isFixed}
										onChange={settings.handleDockEdgeDelayChange}
									/>
								</SettingRow>
								<SettingRow
									previewId="adaptive-mode"
									label={t("settings.dock.adaptive")}
									desc={t("settings.dock.adaptiveDesc")}
								>
									<Switch
										checked={settings.dockAdaptive}
										disabled={!isFixed}
										onChange={settings.toggleDockAdaptive}
									/>
								</SettingRow>
							</>
						}
					>
						<ModeSegments value={dockMode} onChange={settings.setDockModeValue} />
					</SettingRow>
				)}
				{dockEnabled && <DisplayRows kind="dock" settings={settings} />}
			</div>

			{dockEnabled && (
				<>
					<h2 className="setting-group-label">{t("settings5b.groups.size")}</h2>
					<div className="setting-group">
						<OwnRow
							previewId="dock-shape"
							icon={PanelBottomDashed}
							more={
								<OwnRow previewId="dock-radius">
									<StoredRange
										name="bloom-dock-radius"
										min={0}
										max={32}
										step={1}
										text={(px) => `${px} px`}
									/>
								</OwnRow>
							}
						>
							<StoredSelect
								name="bloom-dock-shape"
								options={DOCK_SHAPES}
								label={(shape) =>
									t(
										shape === "split" || shape === "shelf-3d" || shape === "borderless"
											? `morph6c.dock.${shape}`
											: `settings5b.choices.dock.${shape}`
									)
								}
							/>
						</OwnRow>
						<OwnRow previewId="dock-side" icon={PanelLeft}>
							<StoredSegments
								name="bloom-dock-side"
								options={SIDES}
								label={(side) =>
									t(side === "bottom" ? "settings5b.choices.bottom" : `common.${side}`)
								}
							/>
						</OwnRow>
						<OwnRow previewId="dock-scale" icon={Maximize2}>
							<StoredRange
								name="bloom-dock-scale"
								min={0.5}
								max={2}
								step={0.05}
								text={formatPercent}
							/>
						</OwnRow>
					</div>

					<h2 className="setting-group-label">{t("settings.plus.lookGroup")}</h2>
					<div className="setting-group">
						<SettingRow
							previewId="icon-style"
							icon={Palette}
							label={t("settings.dock.iconStyle")}
							desc={t("settings.dock.iconStyleDesc")}
							on={dockIconStyle === "bloom"}
							more={<IconTonePicker />}
						>
							<select
								className="settings-select"
								value={dockIconStyle}
								onChange={(e) => settings.handleDockIconStyleChange(e.target.value)}
							>
								<option value="system">{t("settings.dock.iconStyleSystem")}</option>
								<option value="mono">{t("settings.dock.iconStyleMono")}</option>
								<option value="bloom">{t("settings.dock.iconStyleBloom")}</option>
							</select>
						</SettingRow>
						<SettingRow
							previewId="active-app"
							icon={AppWindow}
							label={t("settings.dock.activeStyle")}
							desc={t("settings.dock.activeStyleDesc")}
						>
							<select
								className="settings-select"
								value={settings.dockActiveStyle}
								onChange={(e) => settings.handleDockActiveStyleChange(e.target.value)}
							>
								{ACTIVE_STYLES.map((style) => (
									<option key={style} value={style}>
										{t(`settings.dock.activeStyles.${style}`)}
									</option>
								))}
							</select>
						</SettingRow>
						<SettingRow
							previewId="start-menu-icon"
							icon={Sparkles}
							label={t("settings.dock.startIcon")}
						>
							<StartIconPicker
								value={settings.startIcon}
								onChange={settings.handleStartIconChange}
							/>
						</SettingRow>
						<IconPack />
						<SettingRow
							previewId="dock-lens"
							icon={ZoomIn}
							label={t("settings.plus.dockLens.title")}
							desc={t("settings.plus.dockLens.desc")}
							on={settings.dockLens}
							more={
								<>
									<OwnRow previewId="lens-mode">
										<StoredSegments
											name="bloom-dock-lens-mode"
											options={LENS_MODES}
											label={(mode) => t(`settings5b.choices.lens.${mode}`)}
										/>
									</OwnRow>
									<OwnRow previewId="lens-peak">
										<StoredRange
											name="bloom-dock-lens-peak"
											min={1.1}
											max={1.8}
											step={0.05}
											text={formatPercent}
										/>
									</OwnRow>
								</>
							}
						>
							<Switch checked={settings.dockLens} onChange={settings.toggleDockLens} />
						</SettingRow>
						<SettingRow
							previewId="icon-only"
							icon={Circle}
							label={t("settings.dock.iconOnly")}
							desc={t("settings.dock.iconOnlyDesc")}
						>
							<Switch checked={settings.dockIconOnly} onChange={settings.toggleDockIconOnly} />
						</SettingRow>
						<OwnRow previewId="dock-labels" icon={Type}>
							<StoredSelect
								name="bloom-dock-labels"
								options={["icons", "names", "ungrouped"]}
								label={(one) => t(`settings5b.choices.labels.${one}`)}
							/>
						</OwnRow>
						<OwnRow previewId="dock-aura" icon={SunDim}>
							<StoredSwitch name="bloom-dock-aura" />
						</OwnRow>
						<OwnRow previewId="dock-launch-anim" icon={Rocket}>
							<StoredSelect
								name="bloom-dock-launch-anim"
								options={LAUNCHES}
								label={(one) => t(`settings5b.choices.launch.${one}`)}
							/>
						</OwnRow>
						<SettingRow
							previewId="badges"
							icon={Bell}
							label={t("settings.dock.badges")}
							desc={t("settings.dock.badgesDesc")}
							on={settings.dockBadges}
							more={
								<OwnRow previewId="badge-style">
									<StoredSegments
										name="bloom-dock-badge-style"
										options={["classic", "accent", "calm-dot"]}
										label={(style) => t(`settings5b.choices.badge.${style}`)}
									/>
								</OwnRow>
							}
						>
							<Switch checked={settings.dockBadges} onChange={settings.toggleDockBadges} />
						</SettingRow>
						<SettingRow
							previewId="app-separator"
							icon={Columns2}
							label={t("ui.dockTab.appSeparator")}
							desc={t("ui.dockTab.showADividerBeforeUnpinnedApps")}
						>
							<Switch
								checked={settings.dockSeparatorEnabled}
								onChange={settings.toggleDockSeparator}
							/>
						</SettingRow>
					</div>

					<h2 className="setting-group-label">{t("settings.plus.appsGroup")}</h2>
					<div className="setting-group">
						<SettingRow
							previewId="show-app-previews"
							icon={AppWindow}
							label={t("settings.dock.previews")}
							desc={t("settings.dock.previewsDesc")}
							on={settings.dockPreviewEnabled}
							more={
								<>
									<SettingRow
										previewId="dock-live-preview"
										label={t("settings.dock.livePreview")}
										desc={t("settings.dock.livePreviewDesc")}
									>
										<Switch {...extra("bloom-dock-live-preview")} />
									</SettingRow>
									<SettingRow
										previewId="dock-live-peek"
										label={t("settings.dock.livePeek")}
										desc={t("settings.dock.livePeekDesc")}
									>
										<Switch {...extra("bloom-dock-live-peek")} />
									</SettingRow>
									<OwnRow previewId="swipe-preview">
										<StoredSwitch name="bloom-dock-swipe-preview" />
									</OwnRow>
								</>
							}
						>
							<Switch checked={settings.dockPreviewEnabled} onChange={settings.toggleDockPreview} />
						</SettingRow>
						<SettingRow
							previewId="dock-flash-alerts"
							icon={Bell}
							label={t("settings.dock.flashAlerts")}
							desc={t("settings.dock.flashAlertsDesc")}
						>
							<Switch {...extra("bloom-dock-flash-alerts")} />
						</SettingRow>
						<OwnRow previewId="dock-progress" icon={Loader}>
							<StoredSwitch name="bloom-dock-progress" />
						</OwnRow>
						<OwnRow previewId="audio-badge" icon={AudioLines}>
							<StoredSwitch name="bloom-dock-audio-badge" />
						</OwnRow>
						<OwnRow previewId="minimize-fly" icon={Minimize2}>
							<StoredSwitch name="bloom-dock-minimize-fly" />
						</OwnRow>
						<OwnRow previewId="alt-tab" icon={GalleryHorizontalEnd}>
							<StoredSwitch name="bloom-alt-tab-enabled" />
						</OwnRow>
						<SettingRow
							previewId="dock-jumplist"
							icon={History}
							label={t("settings.dock.jumplist")}
							desc={t("settings.dock.jumplistDesc")}
						>
							<Switch {...extra("bloom-dock-jumplist-enabled")} />
						</SettingRow>
						<SettingRow
							previewId="dock-middle-click"
							icon={MousePointerClick}
							label={t("settings.dock.middleClick")}
						>
							<Segments
								value={settings.extras["bloom-dock-middle-click"]}
								options={[
									{ value: "new", label: t("settings.dock.middleClickNew") },
									{ value: "close", label: t("settings.dock.middleClickClose") }
								]}
								onChange={(v) => void settings.setExtra("bloom-dock-middle-click", v)}
							/>
						</SettingRow>
						<SettingRow
							previewId="dock-wheel-volume"
							icon={Volume2}
							label={t("settings.dock.wheelVolume")}
							desc={t("settings.dock.wheelVolumeDesc")}
						>
							<Switch {...extra("bloom-dock-wheel-volume")} />
						</SettingRow>
						<SettingRow
							previewId="show-background-apps"
							icon={Layers}
							label={t("ui.dockTab.showBackgroundApps")}
							desc={t("ui.dockTab.keepAppsInTheDockWhenTheyCloseToThe")}
						>
							<Switch
								checked={settings.dockShowBackgroundApps}
								onChange={settings.toggleDockShowBackgroundApps}
							/>
						</SettingRow>
						<SettingRow
							previewId="show-hidden-icons"
							icon={EyeOff}
							label={t("settings.dock.showHiddenIcons")}
							desc={t("settings.dock.showHiddenIconsDesc")}
						>
							<Switch
								checked={settings.dockShowHiddenIcons}
								onChange={settings.toggleDockShowHiddenIcons}
							/>
						</SettingRow>
						<SettingRow
							previewId="win-number-shortcuts"
							icon={Keyboard}
							label={t("settings.dock.winNumber")}
							desc={t("settings.dock.winNumberDesc")}
						>
							<Switch
								checked={settings.dockWinNumberEnabled}
								onChange={settings.toggleDockWinNumber}
							/>
						</SettingRow>
						<SettingRow
							previewId="dock-groups"
							icon={LayoutGrid}
							label={t("settings.dock.groups")}
							desc={t("settings.dock.groupsDesc")}
							more={<GroupsEditor settings={settings} />}
						/>
					</div>

					<h2 className="setting-group-label">{t("settings.plus.extrasGroup")}</h2>
					<div className="setting-group">
						<SettingRow
							previewId="task-view"
							icon={Copy}
							label={t("ui.dock.taskView")}
							desc={t("ui.dockTab.showTheTaskViewButtonBesideStart")}
						>
							<Switch checked={settings.dockTaskView} onChange={settings.toggleDockTaskView} />
						</SettingRow>
						<OwnRow previewId="virtual-desktops" icon={SquareStack}>
							<StoredSwitch name="bloom-dock-desktops" />
						</OwnRow>
						<OwnRow previewId="workspaces" icon={BriefcaseBusiness}>
							<StoredSwitch name="bloom-dock-workspaces" />
						</OwnRow>
						<OwnRow previewId="dock-clock" icon={Clock}>
							<StoredSelect
								name="bloom-dock-clock-corner"
								options={["auto", "always", "off"]}
								label={(one) => t(`settings5b.choices.clock.${one}`)}
							/>
						</OwnRow>
						<SettingRow
							previewId="dock-extras"
							icon={LayoutPanelLeft}
							label={t("ui.dockTab.dockExtras")}
							desc={t("ui.dockTab.showDrivesFoldersAndTheRecycleBinBesideTheApps")}
							on={dockExtrasPosition !== "off"}
							more={<ExtrasOptions settings={settings} />}
						>
							<select
								className="settings-select"
								value={dockExtrasPosition}
								onChange={(e) => settings.handleDockExtrasPositionChange(e.target.value)}
							>
								<option value="off">{t("notch.commandCenter.off")}</option>
								<option value="left">{t("common.left")}</option>
								<option value="right">{t("common.right")}</option>
							</select>
						</SettingRow>
					</div>
				</>
			)}
		</>
	);
});
