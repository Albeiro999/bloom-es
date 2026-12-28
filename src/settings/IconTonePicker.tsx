import { useTranslation } from "../i18n";
import { bloomLookOf } from "../bloomIcons/match";
import { BloomBadge } from "../components/BloomBadge";
import type { BloomIconTone } from "../dockIconStyle";

const TONES: BloomIconTone[] = ["color", "porcelain", "night", "silver"];
const SAMPLE = ["chrome", "whatsapp", "explorer"];

/** The four materials of the Bloom icons, shown as they look in the Dock. */
export function IconTonePicker({
	value,
	onChange
}: {
	value: BloomIconTone;
	onChange: (tone: BloomIconTone) => void;
}) {
	const { t } = useTranslation();
	return (
		<div className="icon-tones" role="radiogroup" aria-label={t("settings.dock.iconTone")}>
			{TONES.map((tone) => (
				<label key={tone} className="icon-tone">
					<input
						type="radio"
						name="icon-tone"
						checked={value === tone}
						onChange={() => onChange(tone)}
					/>
					<span className="icon-tone-sample">
						{SAMPLE.map((id) => (
							<BloomBadge key={id} look={bloomLookOf(id)} tone={tone} />
						))}
					</span>
					{t(`settings.dock.iconTones.${tone}`)}
				</label>
			))}
		</div>
	);
}
