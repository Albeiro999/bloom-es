import {
	AudioLines,
	CloudRain,
	Coffee,
	Pause,
	Play,
	Waves,
	Wind,
	Zap,
	type LucideIcon
} from "lucide-react";
import { useSyncExternalStore } from "react";
import { SOUNDS, ambient, type AmbientSound as Sound } from "../ambientAudio";
import { getFormatLocale, t, useTranslation } from "../i18n";
import "./QuickPanel.css";
import "./AmbientSound.css";

const ICONS: Record<Sound, LucideIcon> = {
	rain: CloudRain,
	brown: Waves,
	pink: AudioLines,
	wind: Wind,
	cafe: Coffee,
	focus40: Zap
};

function Level({
	label,
	value,
	onChange
}: {
	label: string;
	value: number;
	onChange: (value: number) => void;
}) {
	const percent = new Intl.NumberFormat(getFormatLocale(), { style: "percent" });
	return (
		<input
			type="range"
			min={0}
			max={100}
			step={5}
			value={Math.round(value * 100)}
			aria-label={label}
			aria-valuetext={percent.format(value)}
			onChange={(e) => onChange(Number(e.target.value) / 100)}
		/>
	);
}

/** The controls only: the sound goes on without them. The Island calls `ambient.follow`. */
export function AmbientSound({ timerEnabled = false }: { timerEnabled?: boolean }) {
	useTranslation();
	const { playing, ducked, mix } = useSyncExternalStore(ambient.subscribe, ambient.get);
	return (
		<div className="qp" onClick={(e) => e.stopPropagation()}>
			<div className="qp-header">
				<span className="qp-title">{t("islandWidgets.ambient.title")}</span>
				{playing && ducked && (
					<span className="amb-note" role="status">
						{t("islandWidgets.ambient.ducked")}
					</span>
				)}
				<button
					type="button"
					className="qp-icon-btn"
					aria-label={t(playing ? "islandWidgets.ambient.pause" : "islandWidgets.ambient.play")}
					onClick={() => ambient.setPlaying(!playing)}
				>
					{playing ? <Pause /> : <Play />}
				</button>
			</div>
			<label className="amb-row">
				<span>{t("islandWidgets.ambient.volume")}</span>
				<Level
					label={t("islandWidgets.ambient.volume")}
					value={mix.master}
					onChange={(master) => ambient.setMix({ master })}
				/>
			</label>
			<div className="amb-sounds">
				{SOUNDS.map((sound) => {
					const Icon = ICONS[sound];
					const name = t(`islandWidgets.ambient.${sound}`);
					const level = mix.levels[sound];
					return (
						<div key={sound} className={`amb-sound${level > 0 ? " is-on" : ""}`}>
							<Icon size={15} aria-hidden="true" />
							<span>{name}</span>
							<Level
								label={name}
								value={level}
								onChange={(value) => ambient.setMix({ levels: { ...mix.levels, [sound]: value } })}
							/>
						</div>
					);
				})}
			</div>
			{timerEnabled && (
				<div className="amb-row">
					<span>{t("islandWidgets.ambient.withTimer")}</span>
					<button
						type="button"
						className={`qp-switch ${mix.withTimer ? "on" : ""}`}
						role="switch"
						aria-checked={mix.withTimer}
						aria-label={t("islandWidgets.ambient.withTimer")}
						onClick={() => ambient.setMix({ withTimer: !mix.withTimer })}
					>
						<span />
					</button>
				</div>
			)}
		</div>
	);
}
