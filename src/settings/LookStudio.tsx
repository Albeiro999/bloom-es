import {
	memo,
	useContext,
	useEffect,
	useId,
	useMemo,
	useState,
	type CSSProperties,
	type ReactNode
} from "react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import {
	Box,
	Check,
	Copy,
	Flower2,
	Folder,
	Gem,
	Image as Picture,
	MousePointer2,
	Mountain,
	Shapes,
	SquareRoundCorner,
	Trash2,
	Type,
	Waves
} from "lucide-react";
import { bloomLookOf } from "../bloomIcons/match";
import { BloomBadge, LIVING_KEY } from "../components/BloomBadge";
import { EdgeSurface } from "../components/EdgeSurface";
import { LANDSCAPE_KEY, LANDSCAPES, parseLandscape } from "../components/scenes";
import {
	FLOWER_FINISHES,
	FLOWER_SHAPES,
	ICON_MASK_KEY,
	ICON_MASKS,
	parseIconMask,
	type FlowerForm
} from "../dockIconStyle";
import { subscribeSetting } from "../hooks/settingsBus";
import { t, useTranslation } from "../i18n";
import {
	FONTS,
	GEOMETRIES,
	LOOK_KEYS,
	LOOK_STYLES,
	MATERIALS,
	base16Palette,
	decodeLook,
	encodeLook,
	formOfLook,
	parseBase16,
	readRecipe,
	recipeSettings,
	savedSetting,
	validateRecipe,
	type BloomLookRecipe,
	type LookFont,
	type LookResult
} from "../lookEngine";
import { MOTION_PROFILES } from "../motion";
import { loadStyle } from "../styles/loadStyle";
import { STYLE_RECIPES } from "../styles/recipes";
import { lookVariables } from "../theme";
import { Segments, Switch } from "./controls";
import { finishName } from "./IconTonePicker";
import { COMMUNITY, HERITAGE, wearPlace, wearSwatch } from "./palettes";
import { SettingRow } from "./SettingRow";
import { SettingsViewContext } from "./settingsView";
import { paintOf } from "./themes";
import "../App.css";
import "../Dock.css";
import "./LookStudio.css";

type Save = (entries: Record<string, string>) => Promise<unknown>;

// --- The looks the user keeps ---

/** Out of the profiles, as the rest of `bloom-settings-`: a profile changes the look, and not
 * the ones there are to choose from. */
export const LOOKS_KEY = "bloom-settings-looks";
export const MAX_LOOKS = 24;

/** The ones that were kept, leaving out whatever this Bloom cannot put on. */
export function parseLooks(raw: string | null): BloomLookRecipe[] {
	try {
		const kept: unknown = JSON.parse(raw ?? "[]");
		if (!Array.isArray(kept)) return [];
		return kept
			.map(validateRecipe)
			.flatMap((one) => (one.ok && one.recipe.name ? [one.recipe] : []))
			.slice(0, MAX_LOOKS);
	} catch {
		return [];
	}
}

/** With this one first. Another one with its name is replaced. */
export const keepLook = (looks: readonly BloomLookRecipe[], look: BloomLookRecipe) =>
	[look, ...looks.filter(({ name }) => name !== look.name)].slice(0, MAX_LOOKS);

/** What was pasted or opened: the code of a look, or a base16 scheme, whose colors go over the
 * look that is on. */
export function readShared(text: string, now: BloomLookRecipe): LookResult {
	const base16 = parseBase16(text);
	return base16
		? { ok: true, recipe: { ...now, palette: base16Palette(base16, now.palette) } }
		: decodeLook(text);
}

/** Two looks that are seen the same, whatever they are called. */
export const sameLook = (a: BloomLookRecipe, b: BloomLookRecipe) => {
	const seen = ({ palette, ...look }: BloomLookRecipe) =>
		JSON.stringify([
			look.style,
			look.material,
			look.geometry,
			look.font,
			formOfLook(look as BloomLookRecipe),
			look.motion,
			palette.mode,
			palette.surface,
			palette.color.toLowerCase(),
			palette.saturation,
			palette.brightness,
			palette.opacity,
			palette.blur,
			palette.animated
		]);
	return seen(a) === seen(b);
};

// --- A look, in small ---

const FLOWERS = ["chrome", "whatsapp", "spotify"].map(bloomLookOf);

/** The Island and the Dock of a look, with the same pieces the real ones have. */
export const LookSample = memo(function LookSample({ recipe }: { recipe: BloomLookRecipe }) {
	const { variables, light } = useMemo(() => lookVariables(recipe), [recipe]);
	const form = useMemo(() => formOfLook(recipe), [recipe]);
	useEffect(() => void loadStyle(recipe), [recipe]);
	// Elsewhere the contour is drawn with CSS, and needs no canvas.
	const canvas = recipe.geometry === "flare";
	const icon = (face: ReactNode, i: number) => (
		<span key={i} className={`dock-icon-wrapper${i === 1 ? " is-front" : ""}`}>
			<span className="dock-icon">{face}</span>
			{i < 2 && (
				<span className="window-dots">
					<span className="active-indicator" />
				</span>
			)}
		</span>
	);
	return (
		<span
			className={`look-sample${light ? " light-mode" : ""}`}
			data-style={recipe.style}
			data-material={recipe.material}
			data-geometry={recipe.geometry}
			data-font={recipe.font.split(":")[0]}
			style={variables as CSSProperties}
			aria-hidden="true"
			inert
		>
			<span className="bloom">
				<EdgeSurface edge="top" reflective={canvas} />
				<span className="time">9:41</span>
			</span>
			<span className="dock dock-expanded">
				<EdgeSurface edge="bottom" reflective={canvas} />
				{FLOWERS.map((flower, i) => icon(<BloomBadge look={flower} form={form} />, i))}
				{icon(<Folder strokeWidth={1.75} />, FLOWERS.length)}
			</span>
		</span>
	);
});

/** A look to choose: its picture and its name. */
function LookCard({
	recipe,
	name,
	on,
	onChoose,
	children
}: {
	recipe: BloomLookRecipe;
	name: string;
	on: boolean;
	onChoose: () => void;
	children?: ReactNode;
}) {
	return (
		<span className="look-card">
			<button type="button" className="look-choice" aria-pressed={on} onClick={onChoose}>
				<LookSample recipe={recipe} />
				<span className="look-card-name">
					<span>{name}</span>
					{on && <Check size={13} strokeWidth={2.5} aria-hidden="true" />}
				</span>
			</button>
			{children}
		</span>
	);
}

// --- What is on now ---

function useSaved<T>(keys: readonly string[], read: () => T) {
	const [value, setValue] = useState(read);
	useEffect(() => {
		const again = () => setValue(read());
		const stops = keys.map((key) => subscribeSetting(key, again));
		return () => stops.forEach((stop) => stop());
	}, []);
	return [value, setValue] as const;
}

/** A list of names that are all in the catalog, as a `<select>`. */
function Choice<T extends string>({
	value,
	options,
	label,
	onChange
}: {
	value: T;
	options: readonly T[];
	label: (option: T) => string;
	onChange: (value: T) => void;
}) {
	return (
		<select
			className="settings-select"
			value={value}
			onChange={(e) => onChange(e.target.value as T)}
		>
			{options.map((option) => (
				<option key={option} value={option}>
					{label(option)}
				</option>
			))}
		</select>
	);
}

const DEPTHS = { low: 0.6, normal: 1, high: 1.4 };
type Depth = keyof typeof DEPTHS;
const depthOf = (depth: number): Depth => (depth < 0.85 ? "low" : depth > 1.15 ? "high" : "normal");

/** The styles, what each one is made of, the user's own, and how they are shared. */
export function LookStudio({ onSave }: { onSave: Save }) {
	useTranslation();
	const titleId = useId();
	const short = useContext(SettingsViewContext)?.short;
	const [recipe, setRecipe] = useSaved(LOOK_KEYS, readRecipe);
	const [looks, setLooks] = useSaved([LOOKS_KEY], () => parseLooks(savedSetting(LOOKS_KEY)));
	const [mask, setMask] = useSaved([ICON_MASK_KEY], () =>
		parseIconMask(savedSetting(ICON_MASK_KEY))
	);
	const [living, setLiving] = useSaved([LIVING_KEY], () => savedSetting(LIVING_KEY) === "true");
	const [land, setLand] = useSaved([LANDSCAPE_KEY], () =>
		parseLandscape(savedSetting(LANDSCAPE_KEY))
	);
	const [flowers, setFlowers] = useSaved(
		["bloom-dock-icon-style"],
		() => savedSetting("bloom-dock-icon-style") === "bloom"
	);

	const wear = (next: BloomLookRecipe) => {
		setRecipe(next);
		void onSave(recipeSettings(next));
	};
	/** One axis: the look is no longer the one that had that name. */
	const change = (part: Partial<BloomLookRecipe>) => wear({ ...recipe, name: undefined, ...part });
	const keep = (next: BloomLookRecipe[]) => {
		setLooks(next);
		void onSave({ [LOOKS_KEY]: JSON.stringify(next) });
	};
	const form = formOfLook(recipe);
	const customFont = recipe.font.startsWith("custom:");

	const flower = (own: Partial<FlowerForm>, name: string, on: boolean, choose: () => void) => (
		<button
			key={name}
			type="button"
			className="look-flower"
			aria-pressed={on}
			title={name}
			onClick={choose}
		>
			<BloomBadge look={FLOWERS[1]} form={{ ...form, ...own }} />
			<span>{name}</span>
		</button>
	);
	const swatch = (
		id: string,
		name: string,
		colors: readonly string[],
		palette: BloomLookRecipe["palette"]
	) => (
		<button
			key={id}
			type="button"
			className="look-palette"
			aria-pressed={sameLook({ ...recipe, palette }, recipe)}
			onClick={() => change({ palette })}
		>
			<span className="look-palette-colors" aria-hidden="true">
				{colors.map((color) => (
					<i key={color} style={{ background: color }} />
				))}
			</span>
			{name}
		</button>
	);

	return (
		<>
			<div className="setting-group-label" id={titleId}>
				{t("styles16.studio.title")}
			</div>
			<p className="look-note">{t("styles16.studio.desc")}</p>
			<div
				data-preview-id="look-styles"
				className="look-gallery"
				role="group"
				aria-labelledby={titleId}
			>
				{LOOK_STYLES.map((style) => (
					<LookCard
						key={style}
						recipe={STYLE_RECIPES[style]}
						name={t(`lookEngine.style.${style}`)}
						on={recipe.style === style}
						onChoose={() => wear(STYLE_RECIPES[style])}
					/>
				))}
			</div>

			{!short && (
				<>
					<div className="setting-group-label">{t("styles16.studio.mix")}</div>
					<div className="setting-group">
						<SettingRow
							previewId="look-material"
							icon={Gem}
							label={t("lookEngine.axis.material")}
							desc={t("styles16.studio.materialDesc")}
						>
							<Choice
								value={recipe.material}
								options={MATERIALS}
								label={(one) => t(`lookEngine.material.${one}`)}
								onChange={(material) => change({ material })}
							/>
						</SettingRow>
						<SettingRow
							previewId="look-geometry"
							icon={SquareRoundCorner}
							label={t("lookEngine.axis.geometry")}
							desc={t("styles16.studio.geometryDesc")}
						>
							<Choice
								value={recipe.geometry}
								options={GEOMETRIES}
								label={(one) => t(`lookEngine.geometry.${one}`)}
								onChange={(geometry) => change({ geometry })}
							/>
						</SettingRow>
						<SettingRow
							previewId="look-font"
							icon={Type}
							label={t("lookEngine.axis.font")}
							desc={t("styles16.studio.fontDesc")}
							on={customFont}
							more={
								<FontRow
									key={recipe.font}
									font={recipe.font}
									onChange={(font) => change({ font })}
								/>
							}
						>
							<Choice
								value={customFont ? "custom" : recipe.font}
								options={[...FONTS, "custom"]}
								label={(one) => t(`lookEngine.font.${one}`)}
								onChange={(one) =>
									change({ font: one === "custom" ? "custom:Georgia" : (one as LookFont) })
								}
							/>
						</SettingRow>
						<SettingRow
							previewId="look-motion"
							icon={Waves}
							label={t("lookEngine.axis.motion")}
							desc={t("styles16.studio.motionDesc")}
						>
							<Choice
								value={recipe.motion}
								options={MOTION_PROFILES}
								label={(one) => t(`lookEngine.motion.${one}`)}
								onChange={(motion) => change({ motion })}
							/>
						</SettingRow>
					</div>

					<div className="setting-group-label">{t("lookEngine.axis.palette")}</div>
					<div data-preview-id="look-palettes" className="setting-group look-palettes">
						<button
							type="button"
							className="look-palette"
							aria-pressed={recipe.palette.mode === "wallpaper"}
							onClick={() => change({ palette: { ...recipe.palette, mode: "wallpaper" } })}
						>
							<Picture size={16} strokeWidth={1.75} aria-hidden="true" />
							{t("styles16.studio.wallpaper")}
						</button>
						{COMMUNITY.map((one) =>
							swatch(one.id, one.name, one.colors, wearSwatch(one, recipe.palette))
						)}
						{HERITAGE.map((place) =>
							swatch(
								place.id,
								place.name,
								[paintOf(place).glass, place.look.color!],
								wearPlace(place, recipe.palette)
							)
						)}
					</div>

					<div className="setting-group-label">{t("styles16.studio.flowers")}</div>
					<div className="setting-group">
						<div
							data-preview-id="look-flowers"
							className="look-flowers"
							role="group"
							aria-label={t("lookEngine.axis.flowerFinish")}
						>
							{FLOWER_FINISHES.map((finish) =>
								flower({ finish }, finishName(finish), finish === form.finish, () =>
									change({ flowerFinish: finish })
								)
							)}
						</div>
						<div className="look-flowers" role="group" aria-label={t("styles16.studio.shape")}>
							{FLOWER_SHAPES.map((shape) =>
								flower({ shape }, t(`styles16.shape.${shape}`), shape === form.shape, () =>
									change({ flowerShape: shape })
								)
							)}
						</div>
						<SettingRow
							previewId="flower-depth"
							icon={Flower2}
							label={t("styles16.studio.depth")}
							desc={t("styles16.studio.depthDesc")}
						>
							<Segments
								value={depthOf(form.depth)}
								options={(Object.keys(DEPTHS) as Depth[]).map((value) => ({
									value,
									label: t(`styles16.depth.${value}`)
								}))}
								disabled={form.shape !== "natural" && form.shape !== "flower"}
								onChange={(depth) => change({ flowerDepth: DEPTHS[depth] })}
							/>
						</SettingRow>
						<SettingRow
							previewId="flower-living"
							icon={MousePointer2}
							label={t("styles16.studio.living")}
							desc={t("styles16.studio.livingDesc")}
						>
							<Switch
								checked={living}
								onChange={() => {
									setLiving(!living);
									void onSave({ [LIVING_KEY]: String(!living) });
								}}
							/>
						</SettingRow>
						{flowers ? null : (
							<SettingRow
								icon={Box}
								label={t("styles16.studio.useFlowers")}
								desc={t("styles16.studio.useFlowersDesc")}
								action
								onClick={() => {
									setFlowers(true);
									void onSave({ "bloom-dock-icon-style": "bloom" });
								}}
							/>
						)}
						<SettingRow
							previewId="icon-mask"
							icon={Shapes}
							label={t("styles16.studio.mask")}
							desc={t("styles16.studio.maskDesc")}
						>
							<Choice
								value={mask}
								options={ICON_MASKS}
								label={(one) => t(`styles16.mask.${one}`)}
								onChange={(next) => {
									setMask(next);
									void onSave({ [ICON_MASK_KEY]: next });
								}}
							/>
						</SettingRow>
					</div>

					<div className="setting-group-label">{t("styles16.studio.own")}</div>
					<OwnLooks recipe={recipe} looks={looks} onWear={wear} onKeep={keep} />

					<div className="setting-group">
						<SettingRow
							previewId="weather-landscape"
							icon={Mountain}
							label={t("styles16.landscape.title")}
							desc={t("styles16.landscape.desc")}
						>
							<Choice
								value={land}
								options={LANDSCAPES}
								label={(one) => t(`styles16.landscape.${one}`)}
								onChange={(next) => {
									setLand(next);
									void onSave({ [LANDSCAPE_KEY]: next });
								}}
							/>
						</SettingRow>
					</div>
				</>
			)}
		</>
	);
}

/** The name of an installed font. It is used when it is a valid one, and Enter or leaving says so. */
function FontRow({ font, onChange }: { font: LookFont; onChange: (font: LookFont) => void }) {
	const [name, setName] = useState(font.slice("custom:".length));
	const next = `custom:${name.trim()}` as LookFont;
	const valid = validateRecipe({ ...STYLE_RECIPES.bloom, font: next }).ok;
	const use = () => valid && next !== font && onChange(next);
	return (
		<SettingRow label={t("styles16.studio.fontName")} desc={t("styles16.studio.fontNameDesc")}>
			<input
				type="text"
				className="settings-input"
				value={name}
				maxLength={48}
				spellCheck={false}
				aria-invalid={!valid}
				onChange={(e) => setName(e.target.value)}
				onBlur={use}
				onKeyDown={(e) => e.key === "Enter" && use()}
			/>
		</SettingRow>
	);
}

/** Longer than any look or scheme: it is not even read. */
const MAX_FILE = 64 * 1024;

function OwnLooks({
	recipe,
	looks,
	onWear,
	onKeep
}: {
	recipe: BloomLookRecipe;
	looks: BloomLookRecipe[];
	onWear: (recipe: BloomLookRecipe) => void;
	onKeep: (looks: BloomLookRecipe[]) => void;
}) {
	const [name, setName] = useState("");
	const [shared, setShared] = useState("");
	const [copied, setCopied] = useState<"" | "yes" | "no">("");
	const named = validateRecipe({ ...recipe, name: name.trim() });
	const found = useMemo(
		() => (shared.trim() ? readShared(shared, recipe) : null),
		[shared, recipe]
	);

	const copy = () =>
		writeText(encodeLook(recipe)).then(
			() => setCopied("yes"),
			(error) => {
				console.error("Could not copy the look:", error);
				setCopied("no");
			}
		);
	const open = async (file?: File) => {
		// What does not fit is shown as what it is: not a look.
		if (file) setShared(file.size > MAX_FILE ? "?" : await file.text());
	};

	return (
		<div data-preview-id="look-own" className="setting-group look-own">
			{looks.length > 0 && (
				<div className="look-gallery">
					{looks.map((look) => (
						<LookCard
							key={look.name}
							recipe={look}
							name={look.name!}
							on={sameLook(look, recipe)}
							onChoose={() => onWear(look)}
						>
							<button
								type="button"
								className="settings-icon-button look-forget"
								aria-label={t("styles16.studio.forget", { name: look.name! })}
								title={t("styles16.studio.forget", { name: look.name! })}
								onClick={() => onKeep(looks.filter((one) => one !== look))}
							>
								<Trash2 size={13} strokeWidth={2} aria-hidden="true" />
							</button>
						</LookCard>
					))}
				</div>
			)}
			<form
				className="look-line"
				onSubmit={(e) => {
					e.preventDefault();
					if (!named.ok) return;
					onKeep(keepLook(looks, named.recipe));
					setName("");
				}}
			>
				<input
					type="text"
					className="settings-input"
					value={name}
					maxLength={40}
					placeholder={t("styles16.studio.name")}
					aria-label={t("styles16.studio.name")}
					aria-invalid={name.trim() !== "" && !named.ok}
					onChange={(e) => setName(e.target.value)}
				/>
				<button type="submit" className="settings-button" disabled={!name.trim() || !named.ok}>
					{t("styles16.studio.keep")}
				</button>
				<button type="button" className="settings-button" onClick={() => void copy()}>
					<Copy size={13} strokeWidth={2} aria-hidden="true" />
					{t("styles16.studio.copy")}
				</button>
			</form>
			<p className="look-said" role="status">
				{name.trim() && !named.ok
					? t("styles16.studio.badName")
					: copied && t(copied === "yes" ? "styles16.studio.copied" : "styles16.studio.notCopied")}
			</p>
			<div className="look-line">
				<textarea
					className="settings-input look-code"
					rows={2}
					value={shared}
					spellCheck={false}
					placeholder={t("styles16.studio.paste")}
					aria-label={t("styles16.studio.paste")}
					onChange={(e) => setShared(e.target.value)}
				/>
				<label className="settings-button look-open">
					<input
						type="file"
						accept=".bloomlook,.yaml,.yml,.json,.txt"
						onChange={(e) => {
							void open(e.target.files?.[0]);
							// The same file can be opened again.
							e.target.value = "";
						}}
					/>
					{t("styles16.studio.open")}
				</label>
			</div>
			{found && (
				<div className="look-found" role="status">
					{found.ok ? (
						<>
							<LookSample recipe={found.recipe} />
							<span>{found.recipe.name ?? t(`lookEngine.style.${found.recipe.style}`)}</span>
							<button
								type="button"
								className="settings-button"
								onClick={() => {
									onWear(found.recipe);
									setShared("");
								}}
							>
								{t("styles16.studio.wear")}
							</button>
						</>
					) : (
						t(
							`lookEngine.error.${found.error.code}`,
							found.error.code === "value" ? { field: found.error.field } : undefined
						)
					)}
				</div>
			)}
		</div>
	);
}
