import { ArrowDown, ArrowUp, Droplets, RefreshCw, Thermometer, Wind } from "lucide-react";
import { useState, type PointerEvent, type ReactNode } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { conditionKeyForCode, useForecast, weatherIconForCode } from "../hooks/useWeather";
import { useFlag } from "../hooks/useFlag";
import { getFormatLocale, t, useTranslation } from "../i18n";
import { useSettingsSync } from "../hooks/useSettingsSync";
import {
	formatHourLabel,
	formatPercent,
	isSouthernZone,
	systemRegion,
	WIND_LABELS,
	windSpeed,
	windUnit
} from "../regional";
import { hourOf, lookAhead, type DayPoint, type Forecast, type HourPoint } from "../weather";
import { WeatherScene } from "./WeatherScene";
import "./WeatherPanel.css";

export interface WeatherPanelProps {
	/** Opens Bloom's settings, to choose the city. */
	onOpenSettings: () => void;
}

const degrees = (value: number) => `${value}°`.replace("-", "−");

/** "3 pm", or "15 h" with the 24-hour clock. Only the first hour and the one that changes say it. */
function HourLabel({ hours, i, clock24h }: { hours: HourPoint[]; i: number; clock24h: boolean }) {
	const at = (index: number) => formatHourLabel(Number(hours[index].time.slice(11, 13)), clock24h);
	const changes = (index: number) => index > 0 && at(index).unit !== at(index - 1).unit;
	const { hour, unit } = at(i);
	return (
		<span>
			{hour}
			{(changes(i) || (i === 0 && !changes(1))) && <small>{unit}</small>}
		</span>
	);
}

const CURVE = { step: 24.5, height: 26 };

/** The next hours: the temperature draws a line over their icons. */
function Hours({ hours, clock24h }: { hours: HourPoint[]; clock24h: boolean }) {
	const values = hours.map(({ temperature }) => temperature);
	// "−12°" and "104°" are wider than their column; the sign goes first.
	const isWide = values.some((value) => value < -9 || value > 99);
	const top = Math.max(...values);
	// A flat evening stays flat: less than 6 degrees do not fill the height.
	const span = Math.max(6, top - Math.min(...values));
	const points = values.map((value, i) => [
		CURVE.step * (i + 0.5),
		((top - value) / span) * CURVE.height
	]);
	const line = points
		.map(([x, y], i) => {
			if (i === 0) return `M${x} ${y}`;
			const [px, py] = points[i - 1];
			const middle = (px + x) / 2;
			return `C${middle} ${py} ${middle} ${y} ${x} ${y}`;
		})
		.join("");
	return (
		<div className="wx-hours">
			<svg
				className="wx-curve dir-flip"
				width={CURVE.step * hours.length}
				height={CURVE.height}
				aria-hidden="true"
			>
				<path d={line} />
			</svg>
			<ol aria-label={t("weather.panel.hours")}>
				{hours.map(({ time, temperature, code, isDay }, i) => {
					const Icon = weatherIconForCode(code, isDay);
					const label = degrees(temperature);
					return (
						<li key={time} title={t(conditionKeyForCode(code))}>
							<b style={{ transform: `translateY(${points[i][1]}px)` }}>
								{isWide ? label.slice(0, -1) : label}
							</b>
							<Icon size={14} strokeWidth={1.9} />
							<HourLabel hours={hours} i={i} clock24h={clock24h} />
						</li>
					);
				})}
			</ol>
		</div>
	);
}

/** Each day's range on a scale shared by the five, with a dot for the temperature now. */
function Days({ days, now }: { days: DayPoint[]; now: number }) {
	const low = Math.min(...days.map(({ min }) => min));
	const span = Math.max(1, Math.max(...days.map(({ max }) => max)) - low);
	const place = (value: number) => `${Math.min(1, Math.max(0, (value - low) / span)) * 100}%`;
	const weekday = new Intl.DateTimeFormat(getFormatLocale(), { weekday: "short" });
	return (
		<ol className="wx-days" aria-label={t("weather.panel.days")}>
			{days.map(({ date, code, min, max }, i) => {
				const Icon = weatherIconForCode(code);
				const day =
					i === 0
						? t("weather.panel.today")
						: weekday.format(new Date(`${date}T12:00`)).replace(".", "");
				const condition = t(conditionKeyForCode(code));
				return (
					<li
						key={date}
						title={condition}
						aria-label={t("weather.panel.dayRange", {
							day,
							condition,
							min: degrees(min),
							max: degrees(max)
						})}
					>
						<span className="wx-day">{day}</span>
						<Icon size={13} strokeWidth={1.9} />
						<span className="wx-min">{degrees(min)}</span>
						<i className="wx-range">
							<i
								style={{
									insetInlineStart: place(min),
									insetInlineEnd: `calc(100% - ${place(max)})`
								}}
							/>
							{i === 0 && <b style={{ insetInlineStart: place(now) }} />}
						</i>
						<span className="wx-max">{degrees(max)}</span>
					</li>
				);
			})}
		</ol>
	);
}

/** Without a connection the last forecast stays; past this it says when it is from. */
const OLD_MS = 60 * 60 * 1000;

/** An icon and its value: the words, which some languages write very long, are heard. */
function Detail({ says, children }: { says: string; children: ReactNode }) {
	return (
		<li aria-label={says} title={says}>
			{children}
		</li>
	);
}

function Now({ forecast, today, clock24h, onCity, onReload }: NowProps) {
	const wind = useWindUnit();
	const { city, at, temperature, code, feelsLike, windKmh, humidity } = forecast;
	const [reloading, setReloading] = useState(false);
	const reload = () => {
		setReloading(true);
		void onReload().finally(() => setReloading(false));
	};
	const high = t("weather.panel.high", { value: degrees(today.max) });
	const low = t("weather.panel.low", { value: degrees(today.min) });
	const speed = windSpeed(windKmh, wind);
	const readAt = new Date(at).toLocaleString(getFormatLocale(), {
		// "9:40" alone would be of today.
		weekday: new Date(at).toDateString() === new Date().toDateString() ? undefined : "short",
		hour: "numeric",
		minute: "2-digit",
		hour12: !clock24h
	});
	return (
		<>
			<div className="wx-now">
				<h2>
					<button type="button" title={t("weather.panel.changePlace")} onClick={onCity}>
						{city || t("weather.panel.choosePlace")}
					</button>
				</h2>
				<p className="wx-temperature">{degrees(temperature)}</p>
				<p className="wx-condition">{t(conditionKeyForCode(code))}</p>
			</div>
			<ul className="wx-details">
				<Detail says={high}>
					<ArrowUp size={10} strokeWidth={2.6} />
					{degrees(today.max)}
				</Detail>
				<Detail says={low}>
					<ArrowDown size={10} strokeWidth={2.6} />
					{degrees(today.min)}
				</Detail>
				<Detail says={t("weather.panel.feelsLike", { value: degrees(feelsLike) })}>
					<Thermometer size={11} strokeWidth={2.2} />
					{degrees(feelsLike)}
				</Detail>
				<Detail says={t("weather.panel.windSpeed", { speed, unit: WIND_LABELS[wind] })}>
					<Wind size={11} strokeWidth={2.2} />
					{speed} {WIND_LABELS[wind]}
				</Detail>
				<Detail says={t("weather.panel.humidity", { value: humidity })}>
					<Droplets size={11} strokeWidth={2.2} />
					{formatPercent(humidity / 100)}
				</Detail>
			</ul>
			<div className="wx-corner">
				{Date.now() - at > OLD_MS && (
					<p className="wx-read-at">{t("weather.panel.readAt", { time: readAt })}</p>
				)}
				<button
					type="button"
					className={reloading ? "is-busy" : undefined}
					aria-label={t("weather.panel.reload")}
					title={t("weather.panel.reload")}
					disabled={reloading}
					onClick={reload}
				>
					<RefreshCw size={12} strokeWidth={2.2} aria-hidden="true" />
				</button>
			</div>
		</>
	);
}

function useWindUnit() {
	const [setting, setSetting] = useState(() => localStorage.getItem("bloom-weather-wind-unit"));
	useSettingsSync({
		"bloom-weather-wind-unit": {
			set: (value: unknown) => setSetting(String(value)),
			defaultValue: "auto"
		}
	});
	return windUnit(setting, systemRegion()?.wind_unit ?? null);
}

interface NowProps {
	forecast: Forecast;
	today: DayPoint;
	clock24h: boolean;
	onCity: () => void;
	onReload: () => Promise<void>;
}

/** The layers of the picture lean with the pointer. */
function lean(e: PointerEvent<HTMLElement>) {
	const { left, width } = e.currentTarget.getBoundingClientRect();
	const side = e.type === "pointerleave" ? 0 : ((e.clientX - left) / width) * 2 - 1;
	e.currentTarget.style.setProperty("--wx-lean", side.toFixed(2));
}

/** Weather view of the notch: the sky over the Andes and the forecast. */
export function WeatherPanel({ onOpenSettings }: WeatherPanelProps) {
	useTranslation();
	const [state, retry] = useForecast();
	const clock24h = useFlag("bloom-time-format-24h");
	const forecast = state.status === "ready" ? state.forecast : null;
	const ahead = forecast && lookAhead(forecast, Date.now());
	const today = ahead?.days[0];
	const clock = new Date();
	return (
		<section
			className="wx"
			aria-label={t("weather.panel.label")}
			onPointerMove={lean}
			onPointerLeave={lean}
		>
			<WeatherScene
				code={forecast?.code ?? 1}
				hour={ahead?.hour ?? clock.getHours() + clock.getMinutes() / 60}
				sunrise={today?.sunrise ? hourOf(today.sunrise) : 6}
				sunset={today?.sunset ? hourOf(today.sunset) : 18.5}
				south={forecast?.south ?? isSouthernZone()}
			/>
			{forecast && ahead && today ? (
				<>
					<Now
						forecast={forecast}
						today={today}
						clock24h={clock24h}
						onCity={onOpenSettings}
						onReload={retry}
					/>
					<div className="wx-ahead">
						<Hours hours={ahead.hours} clock24h={clock24h} />
						<Days days={ahead.days} now={forecast.temperature} />
					</div>
					<button
						type="button"
						className="wx-source"
						onClick={() =>
							void openUrl(
								forecast.source === "met-norway" ? "https://www.met.no/" : "https://open-meteo.com/"
							)
						}
					>
						{t(
							forecast.source === "met-norway" ? "weather.panel.sourceMet" : "weather.panel.source"
						)}
					</button>
				</>
			) : (
				<div className="wx-notice" role="status">
					{state.status === "no-place" && (
						<>
							<p>{t("weather.panel.noPlace")}</p>
							<button type="button" onClick={onOpenSettings}>
								{t("weather.panel.choosePlace")}
							</button>
						</>
					)}
					{state.status === "failed" && (
						<>
							<p>{t(navigator.onLine ? "weather.panel.failed" : "weather.panel.offline")}</p>
							<button type="button" onClick={() => void retry()}>
								{t("weather.panel.retry")}
							</button>
						</>
					)}
					{state.status === "loading" && <p className="is-late">{t("weather.panel.loading")}</p>}
				</div>
			)}
		</section>
	);
}
