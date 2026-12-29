import { memo } from "react";
import {
	ArrowLeftToLine,
	ArrowRightToLine,
	ChartNoAxesColumnIncreasing,
	Clock,
	MoveHorizontal,
	Shapes,
	Sun,
	Volume2
} from "lucide-react";
import { useMonitors } from "../hooks/useMonitors";
import {
	HUD_EDGE_KEY,
	HUD_LAYOUT_KEY,
	HUD_LAYOUTS,
	HUD_METER_KEY,
	HUD_METERS,
	parseHudLayout,
	parseHudMeter
} from "../hudLayout";
import { suggestsStackedHuds, type HudSide } from "../hudSide";
import { setSettingValue } from "../hooks/useSettingStore";
import { t, useTranslation } from "../i18n";
import { EdgeDelayRange, Segments, Switch } from "./controls";
import { LayoutSample, MeterSample } from "./HudSamples";
import { SettingRow } from "./SettingRow";
import { OwnRow, StoredSegments, Tiles, useStored } from "./storeControls";
import type { useSettings } from "./useSettings";

const edgeIcon = (side: HudSide) => (side === "left" ? ArrowLeftToLine : ArrowRightToLine);

const edgeDesc = (side: HudSide) =>
	t(side === "left" ? "settings.overlays.edgeDescLeft" : "settings.overlays.edgeDescRight");

/** How both bars look: the shape, how the level is told and, for the capsule, its edge. */
function LookRows() {
	const layout = parseHudLayout(useStored(HUD_LAYOUT_KEY));
	const meter = parseHudMeter(useStored(HUD_METER_KEY));
	const layoutName = (one: string) => t(`surfaces4c.hud.layout.${one}`);
	const meterName = (one: string) => t(`surfaces4c.hud.meter.${one}`);
	return (
		<div className="setting-group">
			<OwnRow
				previewId="hud-layout"
				icon={Shapes}
				desc={`${layoutName(layout)}. ${t(`surfaces4c.hud.layoutDesc.${layout}`)}`}
				more={
					<>
						<Tiles
							label={t("settings5b.rows.hud-layout.title")}
							value={layout}
							options={HUD_LAYOUTS}
							name={layoutName}
							sample={(one) => <LayoutSample layout={one} />}
							onChange={(one) => void setSettingValue(HUD_LAYOUT_KEY, one)}
						/>
						{layout === "horizontal-pill" && (
							<OwnRow previewId="hud-edge">
								<StoredSegments
									name={HUD_EDGE_KEY}
									options={["top", "bottom"]}
									label={(edge) => t(`surfaces4c.hud.edge.${edge}`)}
								/>
							</OwnRow>
						)}
					</>
				}
			/>
			<OwnRow
				previewId="hud-meter"
				icon={ChartNoAxesColumnIncreasing}
				desc={meterName(meter)}
				more={
					<Tiles
						label={t("settings5b.rows.hud-meter.title")}
						value={meter}
						options={HUD_METERS}
						name={meterName}
						sample={(one) => <MeterSample meter={one} />}
						onChange={(one) => void setSettingValue(HUD_METER_KEY, one)}
					/>
				}
			/>
		</div>
	);
}

export const OverlaysTab = memo(function OverlaysTab({
	settings
}: {
	settings: ReturnType<typeof useSettings>;
}) {
	useTranslation();
	const { volumeOverlayEnabled, brightnessOverlayEnabled } = settings;
	// With both HUDs on one edge and volume able to open from it, the edge is
	// shared: one hover opens both when they stack, else volume first (see
	// `hud::edge_claims` in services.rs). Settings can't tell which applies,
	// so the hint covers both.
	const volumeOwnsSharedEdge =
		settings.volumeOverlayPosition === settings.brightnessOverlayPosition &&
		volumeOverlayEnabled &&
		settings.volumeEdgeEnabled;
	const screen = useMonitors().find((monitor) => monitor.is_primary);
	const suggestStacked =
		!!screen &&
		volumeOverlayEnabled &&
		brightnessOverlayEnabled &&
		suggestsStackedHuds(
			settings.volumeOverlayPosition,
			settings.brightnessOverlayPosition,
			screen.width,
			screen.height,
			screen.scale_factor * settings.scale
		);
	const sides = [
		{ value: "left", label: t("common.left") },
		{ value: "right", label: t("common.right") }
	] as const;

	return (
		<>
			{suggestStacked && (
				<div className="settings-tip">
					<span>{t("settings.overlays.ultrawide")}</span>
					<button
						type="button"
						className="settings-button"
						onClick={() =>
							settings.handleBrightnessOverlayPositionChange(settings.volumeOverlayPosition)
						}
					>
						{t("settings.overlays.ultrawideAction")}
					</button>
				</div>
			)}
			<LookRows />
			<div className="setting-group">
				<SettingRow
					previewId="volume-hud"
					icon={Volume2}
					label={t("settings.overlays.volume")}
					desc={t("settings.overlays.volumeDesc")}
				>
					<Switch checked={volumeOverlayEnabled} onChange={settings.toggleVolumeOverlay} />
				</SettingRow>
				<SettingRow
					previewId="volume-position"
					icon={MoveHorizontal}
					label={t("settings.overlays.position")}
					of={t("notch.music.volume")}
					desc={t("settings.overlays.volumePositionDesc")}
				>
					<Segments
						value={settings.volumeOverlayPosition}
						options={sides}
						disabled={!volumeOverlayEnabled}
						onChange={settings.handleVolumeOverlayPositionChange}
					/>
				</SettingRow>
				<SettingRow
					previewId="volume-edge-hover"
					icon={edgeIcon(settings.volumeOverlayPosition)}
					label={t("settings.overlays.volumeEdge")}
					of={t("notch.music.volume")}
					desc={edgeDesc(settings.volumeOverlayPosition)}
				>
					<Switch
						checked={settings.volumeEdgeEnabled}
						disabled={!volumeOverlayEnabled}
						onChange={settings.toggleVolumeEdge}
					/>
				</SettingRow>
			</div>

			<div className="setting-group">
				<SettingRow
					previewId="brightness-hud"
					icon={Sun}
					label={t("settings.overlays.brightness")}
					desc={t("settings.overlays.brightnessDesc")}
				>
					<Switch checked={brightnessOverlayEnabled} onChange={settings.toggleBrightnessOverlay} />
				</SettingRow>
				<SettingRow
					previewId="brightness-position"
					icon={MoveHorizontal}
					label={t("settings.overlays.position")}
					of={t("notch.commandCenter.brightness")}
					desc={t("settings.overlays.brightnessPositionDesc")}
				>
					<Segments
						value={settings.brightnessOverlayPosition}
						options={sides}
						disabled={!brightnessOverlayEnabled}
						onChange={settings.handleBrightnessOverlayPositionChange}
					/>
				</SettingRow>
				<SettingRow
					previewId="brightness-edge-hover"
					icon={edgeIcon(settings.brightnessOverlayPosition)}
					label={t("settings.overlays.brightnessEdge")}
					of={t("notch.commandCenter.brightness")}
					desc={
						volumeOwnsSharedEdge
							? t("settings.overlays.edgeSharedDesc")
							: edgeDesc(settings.brightnessOverlayPosition)
					}
				>
					<Switch
						checked={settings.brightnessEdgeEnabled}
						disabled={!brightnessOverlayEnabled}
						onChange={settings.toggleBrightnessEdge}
					/>
				</SettingRow>
			</div>
			<div className="setting-group">
				<SettingRow
					previewId="overlay-edge-delay"
					icon={Clock}
					label={t("settings.overlays.edgeDelay")}
					desc={t("settings.overlays.edgeDelayDesc")}
				>
					<EdgeDelayRange
						value={settings.overlayEdgeDelay}
						onChange={settings.handleOverlayEdgeDelayChange}
						disabled={
							!(
								(volumeOverlayEnabled && settings.volumeEdgeEnabled) ||
								(brightnessOverlayEnabled && settings.brightnessEdgeEnabled)
							)
						}
					/>
				</SettingRow>
			</div>
		</>
	);
});
