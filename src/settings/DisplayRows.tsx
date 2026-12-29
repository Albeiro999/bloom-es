import { Monitor } from "lucide-react";
import { useMonitors } from "../hooks/useMonitors";
import { t, useTranslation } from "../i18n";
import {
	asMonitorSelectionMode,
	displayLabel,
	displayMeta,
	monitorModeOverride,
	normalizeBehaviorMode,
	sameMonitorId,
	type BehaviorMode
} from "../monitors";
import { Switch } from "./controls";
import { SettingRow } from "./SettingRow";
import type { useSettings } from "./useSettings";

type Settings = ReturnType<typeof useSettings>;

const MODE_LABEL_KEYS: Record<BehaviorMode, string> = {
	fixed: "common.behavior.fixed",
	smart: "common.behavior.smart",
	peek: "notch.commandCenter.hidden",
	off: "settings5b.choices.off"
};

/** On which displays the Island or the Dock shows. Nothing to choose with one. */
export function DisplayRows({ kind, settings }: { kind: "notch" | "dock"; settings: Settings }) {
	useTranslation();
	const monitors = useMonitors();
	if (monitors.length < 2) return null;

	const dock = kind === "dock";
	const mode = dock ? settings.dockMonitors : settings.notchMonitors;
	const ids = dock ? settings.dockMonitorIds : settings.notchMonitorIds;
	const overrides = dock ? settings.dockMonitorModes : settings.notchMonitorModes;
	const setOverride = dock ? settings.setDockMonitorMode : settings.setNotchMonitorMode;
	const general = normalizeBehaviorMode(
		dock ? settings.dockMode : settings.notchMode,
		dock ? "smart" : "fixed"
	);
	const isPicked = (id: string) => ids.some((picked) => sameMonitorId(picked, id));
	// With none of the chosen ones connected, the main display takes over.
	const nonePicked = !monitors.some((monitor) => isPicked(monitor.id));
	const shown = monitors.filter(
		(monitor) =>
			mode === "all" ||
			(mode === "selected" && isPicked(monitor.id)) ||
			(monitor.is_primary && (mode === "primary" || nonePicked))
	);
	const name = (monitor: (typeof monitors)[number]) =>
		monitor.is_primary
			? `${displayLabel(monitor, t)} (${t("settings.displays.primaryBadge")})`
			: displayLabel(monitor, t);

	return (
		<SettingRow
			previewId={`${kind}-displays`}
			icon={Monitor}
			label={t("settings.displays.showOn")}
			desc={t(dock ? "settings.displays.dockDescription" : "settings.displays.notchDescription")}
			on={mode !== "primary"}
			more={
				<>
					{mode === "selected" && (
						<>
							{monitors.map((monitor) => (
								<SettingRow key={monitor.id} label={name(monitor)} desc={displayMeta(monitor)}>
									<Switch
										checked={isPicked(monitor.id)}
										onChange={() =>
											dock
												? settings.toggleDockMonitorId(monitor.id)
												: settings.toggleNotchMonitorId(monitor.id)
										}
									/>
								</SettingRow>
							))}
							{nonePicked && (
								<p className="setting-note">{t("settings.displays.selectedHint")}</p>
							)}
						</>
					)}
					{shown.map((monitor) => (
						<SettingRow
							key={monitor.id}
							label={t("settings.behavior.behaviorFor", { display: name(monitor) })}
						>
							<select
								className="settings-select"
								value={monitorModeOverride(overrides, monitor.id) ?? ""}
								onChange={(e) =>
									setOverride(monitor.id, (e.target.value || null) as BehaviorMode | null)
								}
							>
								<option value="">
									{t("settings.behavior.useDefault", { mode: t(MODE_LABEL_KEYS[general]) })}
								</option>
								{(Object.keys(MODE_LABEL_KEYS) as BehaviorMode[]).map((option) => (
									<option key={option} value={option}>
										{t(MODE_LABEL_KEYS[option])}
									</option>
								))}
							</select>
						</SettingRow>
					))}
					{dock ? (
						<SettingRow
							previewId="per-monitor-apps"
							label={t("settings.dock.perMonitorApps")}
							desc={t("settings.dock.perMonitorAppsDesc")}
						>
							<Switch
								checked={settings.dockPerMonitorApps}
								onChange={settings.toggleDockPerMonitorApps}
							/>
						</SettingRow>
					) : (
						<SettingRow
							previewId="media-all-displays"
							label={t("settings.notch.mediaAllDisplays")}
							desc={t("settings.notch.mediaAllDisplaysDesc")}
						>
							<Switch
								checked={settings.notchMediaAllDisplays}
								onChange={settings.toggleNotchMediaAllDisplays}
							/>
						</SettingRow>
					)}
				</>
			}
		>
			<select
				className="settings-select"
				value={mode}
				onChange={(e) => {
					const next = asMonitorSelectionMode(e.target.value);
					if (dock) settings.setDockMonitorsValue(next);
					else settings.setNotchMonitorsValue(next);
				}}
			>
				<option value="primary">{t("settings.displays.primaryDisplay")}</option>
				<option value="all">{t("settings.displays.allDisplays")}</option>
				<option value="selected">{t("settings.displays.selectedDisplays")}</option>
			</select>
		</SettingRow>
	);
}
