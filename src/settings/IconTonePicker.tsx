import { bloomLookOf } from "../bloomIcons/match";
import { BloomBadge } from "../components/BloomBadge";
import { FLOWER_FINISHES, toneOf, type BloomIconFinish, type FlowerForm } from "../dockIconStyle";
import { setSettingValues, settingNow, useSettingsRead } from "../hooks/useSettingStore";
import { t } from "../i18n";
import { formOfLook, LOOK_KEYS, readRecipe, RECIPE_KEY } from "../lookEngine";
import { Tiles } from "./storeControls";

const SAMPLE = ["chrome", "whatsapp", "explorer"].map(bloomLookOf);

export const finishName = (finish: BloomIconFinish) =>
	t(
		`${["color", "porcelain", "night", "silver"].includes(finish) ? "lookEngine.flowerFinish" : "styles16.finish"}.${finish}`
	);

/** The finishes of the Bloom flowers, as they look in the Dock. It is the one of the look
 * (LookStudio): changed here, it is changed there. */
export function IconTonePicker() {
	const form = JSON.parse(
		useSettingsRead(LOOK_KEYS, () => JSON.stringify(formOfLook(readRecipe(settingNow))))
	) as FlowerForm;
	return (
		<Tiles
			label={t("settings.dock.iconTone")}
			value={form.finish}
			options={FLOWER_FINISHES}
			name={finishName}
			sample={(finish) =>
				SAMPLE.map((look, i) => <BloomBadge key={i} look={look} form={{ ...form, finish }} />)
			}
			onChange={(flowerFinish) =>
				void setSettingValues({
					"bloom-dock-icon-tone": toneOf(flowerFinish),
					// The look is no longer the one that had that name.
					[RECIPE_KEY]: JSON.stringify({ ...readRecipe(settingNow), name: undefined, flowerFinish })
				})
			}
		/>
	);
}
