import { invoke } from "@tauri-apps/api/core";
import { BatteryCharging, BatteryMedium } from "lucide-react";
import { useEffect, useState } from "react";
import type { DockSide } from "../dockGeometry";
import { useFlag } from "../hooks/useFlag";
import { useWeather } from "../hooks/useWeather";
import { getFormatLocale, t, useTranslation } from "../i18n";
import "./DockClockCorner.css";

interface Battery {
	has_battery: boolean;
	percent: number | null;
	charging: boolean;
}

/** Not in TypeScript's types, and not in every webview. */
type BatteryNavigator = Navigator & { getBattery?: () => Promise<EventTarget> };

/** The time, redrawn right when the minute changes. */
function useMinute() {
	const [now, setNow] = useState(() => new Date());
	useEffect(() => {
		let timer = 0;
		const next = () => {
			timer = window.setTimeout(() => {
				setNow(new Date());
				next();
			}, 60_000 - (Date.now() % 60_000));
		};
		setNow(new Date());
		next();
		return () => clearTimeout(timer);
	}, []);
	return now;
}

function useBattery() {
	const [battery, setBattery] = useState<Battery | null>(null);
	useEffect(() => {
		let gone = false;
		let manager: EventTarget | undefined;
		const read = () =>
			void invoke<Battery>("get_battery_details")
				.then((value) => {
					if (!gone) setBattery(value);
				})
				.catch((error) => console.warn("Could not read the battery:", error));
		read();
		(navigator as BatteryNavigator)
			.getBattery?.()
			.then((found) => {
				if (gone) return;
				manager = found;
				found.addEventListener("levelchange", read);
				found.addEventListener("chargingchange", read);
			})
			.catch(() => {});
		return () => {
			gone = true;
			manager?.removeEventListener("levelchange", read);
			manager?.removeEventListener("chargingchange", read);
		};
	}, []);
	return battery;
}

export function DockClockCorner({ side }: { side: DockSide }) {
	useTranslation();
	const now = useMinute();
	const full = useFlag("bloom-time-format-24h", true);
	const weatherOn = useFlag("bloom-weather-enabled", true);
	const { temperature, weatherIcon: WeatherIcon, weatherCondition } = useWeather(weatherOn);
	const battery = useBattery();

	const locale = getFormatLocale();
	const time = new Intl.DateTimeFormat(locale, {
		hour: "numeric",
		minute: "2-digit",
		hourCycle: full ? "h23" : "h12"
	})
		.formatToParts(now)
		.filter((part) => part.type !== "dayPeriod")
		.map((part) => part.value)
		.join("")
		.trim();
	const date = new Intl.DateTimeFormat(locale, { dateStyle: "full" }).format(now);
	const percent = battery?.has_battery ? battery.percent : null;
	const BatteryIcon = battery?.charging ? BatteryCharging : BatteryMedium;

	return (
		<div
			className={`dock-clock${side === "bottom" ? "" : " dock-clock-side"}`}
			data-dock-room
			role="group"
			aria-label={t("dock5d.clock.label")}
		>
			<span className="dock-clock-time" title={date}>
				{time}
			</span>
			<span className="dock-clock-line">
				{percent !== null && (
					<span
						className="dock-clock-item"
						role="img"
						aria-label={t(
							battery!.charging ? "dock5d.clock.charging" : "dock5d.clock.battery",
							{ percent }
						)}
					>
						<BatteryIcon size={12} strokeWidth={1.75} />
						{percent}%
					</span>
				)}
				{weatherOn && temperature !== null && (
					<span className="dock-clock-item" title={weatherCondition}>
						<WeatherIcon size={12} strokeWidth={1.75} />
						{Math.round(temperature)}°
					</span>
				)}
			</span>
		</div>
	);
}
