import { memo } from "react";
import {
	AppWindow,
	Blend,
	CloudSun,
	Contrast,
	Droplet,
	Droplets,
	Maximize2,
	Palette,
	Sparkles,
	Square,
	Sun,
	Sunset,
	Waves
} from "lucide-react";
import { setSettingValue } from "../hooks/useSettingStore";
import { t, useTranslation } from "../i18n";
import { formatPercent } from "../regional";
import { ISLAND_SHAPES, parseIslandShape } from "../windowRegion";
import "../styles/morph.css";
import { Range, Segments, Switch } from "./controls";
import { LookStudio } from "./LookStudio";
import { SettingRow } from "./SettingRow";
import { OwnRow, StoredSelect, StoredSwitch, Tiles, useStored } from "./storeControls";
import { ThemeGallery } from "./ThemeGallery";

interface AppearanceTabProps {
	themeMode: string;
	handleThemeModeChange: (mode: string) => void;
	themeColor: string;
	handleThemeColorChange: (color: string) => void;
	themeOpacity: number;
	handleOpacityChange: (val: number) => void;
	themeBlur: number;
	handleBlurChange: (val: number) => void;
	themeAnimated: string;
	handleAnimatedChange: (val: string) => void;
	themeSaturation: number;
	handleSaturationChange: (val: number) => void;
	themeBrightness: number;
	handleBrightnessChange: (val: number) => void;
	cornersEnabled: boolean;
	toggleCorners: () => void;
	edgeShineEnabled: boolean;
	toggleEdgeShine: () => void;
	scale: number;
	handleScaleChange: (val: number) => void;
	/** Keeps several settings at once; what a theme is made of. */
	saveLook: (entries: Record<string, string>) => Promise<unknown>;
}

const BACKDROPS = ["none", "acrylic", "mica", "mica-alt"] as const;

function IslandShapeTiles() {
	const shape = parseIslandShape(useStored("bloom-notch-shape"));
	return (
		<Tiles
			label={t("morph6c.island.title")}
			value={shape}
			options={ISLAND_SHAPES}
			name={(one) => t(`morph6c.island.${one}`)}
			sample={(one) => (
				<span className="morph-sample" data-shape={one}>
					<i />
				</span>
			)}
			onChange={(one) => void setSettingValue("bloom-notch-shape", one)}
		/>
	);
}

const SMALLEST = 0.8;
const BIGGEST = 1.3;

export const AppearanceTab = memo(function AppearanceTab({
	themeMode,
	handleThemeModeChange,
	themeColor,
	handleThemeColorChange,
	themeOpacity,
	handleOpacityChange,
	themeBlur,
	handleBlurChange,
	themeAnimated,
	handleAnimatedChange,
	themeSaturation,
	handleSaturationChange,
	themeBrightness,
	handleBrightnessChange,
	cornersEnabled,
	toggleCorners,
	edgeShineEnabled,
	toggleEdgeShine,
	scale,
	handleScaleChange,
	saveLook
}: AppearanceTabProps) {
	useTranslation();
	const resize = (step: number) => handleScaleChange(Number((scale + step).toFixed(1)));

	return (
		<>
			<div className="setting-group-label">{t("settings.themes.title")}</div>
			<ThemeGallery
				onSave={saveLook}
				look={{
					mode: themeMode,
					color: themeColor,
					saturation: themeSaturation,
					brightness: themeBrightness,
					opacity: themeOpacity,
					blur: themeBlur,
					animated: themeAnimated
				}}
			/>

			<LookStudio onSave={saveLook} />

			<div className="setting-group-label">{t("morph6c.island.title")}</div>
			<div className="setting-group">
				<IslandShapeTiles />
			</div>

			<div className="setting-group-label">{t("settings.plus.look.colorGroup")}</div>
			<div className="setting-group">
				<SettingRow
					previewId="theme-mode"
					icon={Palette}
					label={t("settings.plus.look.mode")}
					desc={t("settings.plus.look.modeDesc")}
					on={["custom", "adaptive", "wallpaper"].includes(themeMode)}
					more={
						<>
							{themeMode === "custom" && (
								<SettingRow
									previewId="custom-theme-color"
									icon={Droplet}
									label={t("settings.plus.look.color")}
									desc={t("settings.plus.look.colorDesc")}
								>
									<span className="color-picker-row">
										<span className="color-picker-label">{themeColor.toUpperCase()}</span>
										<input
											type="color"
											className="color-picker-input"
											aria-label={t("settings.plus.look.pick")}
											value={themeColor}
											onChange={(e) => handleThemeColorChange(e.target.value)}
										/>
									</span>
								</SettingRow>
							)}
							<SettingRow
								previewId="color-saturation"
								icon={Droplets}
								label={t("settings.plus.look.saturation")}
								desc={t("settings.plus.look.saturationDesc")}
							>
								<Range
									min={0}
									max={1}
									step={0.01}
									value={themeSaturation}
									text={formatPercent(themeSaturation)}
									onChange={handleSaturationChange}
								/>
							</SettingRow>
							<SettingRow
								previewId="background-brightness"
								icon={Sun}
								label={t("settings.plus.look.brightness")}
								desc={t("settings.plus.look.brightnessDesc")}
							>
								<Range
									min={0}
									max={1}
									step={0.01}
									value={themeBrightness}
									text={formatPercent(themeBrightness)}
									onChange={handleBrightnessChange}
								/>
							</SettingRow>
						</>
					}
				>
					<select
						className="settings-select"
						value={themeMode}
						onChange={(e) => handleThemeModeChange(e.target.value)}
					>
						{["dark", "light", "system", "custom", "adaptive"].map((mode) => (
							<option key={mode} value={mode}>
								{t(`settings.plus.look.modes.${mode}`)}
							</option>
						))}
						<option value="wallpaper">{t("styles16.studio.modeWallpaper")}</option>
					</select>
				</SettingRow>
				<SettingRow
					previewId="background-opacity"
					icon={Contrast}
					label={t("settings.plus.look.opacity")}
					desc={t("settings.plus.look.opacityDesc")}
				>
					<Range
						min={0.1}
						max={1}
						step={0.05}
						value={themeOpacity}
						text={formatPercent(themeOpacity)}
						onChange={handleOpacityChange}
					/>
				</SettingRow>
				<SettingRow
					previewId="background-blur"
					icon={Blend}
					label={t("settings.plus.look.blur")}
					desc={t("settings.plus.look.blurDesc")}
				>
					<Range
						min={0}
						max={40}
						step={1}
						value={themeBlur}
						text={`${themeBlur} px`}
						onChange={handleBlurChange}
					/>
				</SettingRow>
				<SettingRow
					previewId="background-animated"
					icon={Waves}
					label={t("settings.plus.look.animated")}
					desc={t("settings.plus.look.animatedDesc")}
				>
					<Segments
						value={themeAnimated}
						options={[
							{ value: "off", label: t("settings.plus.look.still") },
							{ value: "aurora", label: t("settings.appearance.animatedAurora") },
							{ value: "pulse", label: t("settings.appearance.animatedPulse") }
						]}
						onChange={handleAnimatedChange}
					/>
				</SettingRow>
				<OwnRow
					previewId="backdrop-mode"
					icon={AppWindow}
					more={<p className="setting-note">{t("settings5b.backdropNote")}</p>}
				>
					<StoredSelect
						name="bloom-backdrop-mode"
						options={BACKDROPS}
						label={(mode) => t(`settings5b.choices.backdrop.${mode}`)}
					/>
				</OwnRow>
				<OwnRow previewId="circadian" icon={Sunset}>
					<StoredSwitch name="bloom-circadian-enabled" />
				</OwnRow>
				<OwnRow previewId="weather-tint" icon={CloudSun}>
					<StoredSwitch name="bloom-weather-tint-enabled" />
				</OwnRow>
			</div>

			<div className="setting-group-label">{t("settings.groups.display")}</div>
			<div className="setting-group">
				<SettingRow
					previewId="ui-font-scale"
					icon={Maximize2}
					label={t("settings.plus.look.size")}
					desc={t("settings.plus.look.sizeDesc")}
				>
					<div className="scale-button-container">
						<button
							type="button"
							className="scale-adjust-btn"
							aria-label={t("settings.plus.look.smaller")}
							title={t("settings.plus.look.smaller")}
							disabled={scale <= SMALLEST}
							onClick={() => resize(-0.1)}
						>
							−
						</button>
						<span className="scale-display-value" aria-live="polite">
							{formatPercent(scale)}
						</span>
						<button
							type="button"
							className="scale-adjust-btn"
							aria-label={t("settings.plus.look.bigger")}
							title={t("settings.plus.look.bigger")}
							disabled={scale >= BIGGEST}
							onClick={() => resize(0.1)}
						>
							+
						</button>
					</div>
				</SettingRow>
				<SettingRow
					previewId="edge-shine"
					icon={Sparkles}
					label={t("settings.plus.look.shine")}
					desc={t("settings.plus.look.shineDesc")}
				>
					<Switch checked={edgeShineEnabled} onChange={toggleEdgeShine} />
				</SettingRow>
				<SettingRow
					previewId="screen-corners"
					icon={Square}
					label={t("settings.plus.look.corners")}
					desc={t("settings.plus.look.cornersDesc")}
				>
					<Switch checked={cornersEnabled} onChange={toggleCorners} />
				</SettingRow>
			</div>
		</>
	);
});
