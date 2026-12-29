import { memo, useEffect, useId, useRef } from "react";
import { useIconColors } from "../bloomIcons/iconColors";
import type { BloomLook } from "../bloomIcons/match";
import { PETALS } from "../bloomIcons/petals";
import type { BloomIconTone } from "../dockIconStyle";
import { motionReduced } from "../motion";
import "./BloomBadge.css";

interface BloomBadgeProps {
	look: BloomLook;
	/** Real icon of a program outside the catalog: gives the flower its colors
	 * and sits in the middle of it. */
	icon?: string | null;
	tone?: BloomIconTone;
	/** Accessible name; the badge is decorative when omitted. */
	label?: string;
	/** Small marker in the corner (e.g. a Recycle Bin with items). */
	dot?: boolean;
	/** The petals turn while the program opens. */
	spin?: boolean;
}

/** One turn of the petals while a program opens, in ms. */
const TURN_MS = 1200;

/** Bloom-style app icon: every program is a flower of its own. Sized by CSS. */
export const BloomBadge = memo(function BloomBadge({
	look,
	icon,
	tone = "color",
	label,
	dot,
	spin
}: BloomBadgeProps) {
	const id = useId();
	const { app } = look;
	const own = look.app === null ? look : null;
	const found = useIconColors(own && icon);
	const colors = app?.colors ?? own?.colors ?? found ?? ["#aab2c0", "#69727f"];
	const petals = PETALS[app?.petals ?? own!.petals];
	const [light, deep] = [colors[0], colors[colors.length - 1]];
	// The soft ink is opaque, so it shows both on the petals and on the main ink.
	const paint = {
		color: {
			stops: colors,
			main: app?.ink ?? "#fff",
			soft: `color-mix(in srgb, ${app?.ink ?? "#fff"} 58%, ${deep})`
		},
		porcelain: { stops: ["#fff", "#d3d7de"], main: deep, soft: light },
		night: {
			stops: ["#363942", "#15171b"],
			// Lifted a little: the grey brands would sink into the dark petals.
			main: `color-mix(in srgb, ${light} 78%, #fff)`,
			soft: `color-mix(in srgb, ${light} 52%, #1d1f25)`
		},
		silver: { stops: ["#f5f6f8", "#c3c7cf"], main: "#1b1d22", soft: "#7f848e" }
	}[tone];
	const sectors = tone === "color" && app?.sectors;
	const badge = useRef<HTMLSpanElement>(null);

	// The petals turn at a steady pace while the program opens, then coast to the
	// next place where the flower looks as it does at rest. They use `rotate`,
	// which adds to the `transform` they turn with on hover.
	useEffect(() => {
		if (!spin || motionReduced()) return;
		const petalNodes = [...badge.current!.querySelectorAll(".bloom-badge-petals")];
		const turns = petalNodes.map((node) =>
			node.animate(
				{ rotate: ["0deg", "360deg"] },
				{ duration: TURN_MS, iterations: Number.POSITIVE_INFINITY }
			)
		);
		return () => {
			const turned = ((Number(turns[0].currentTime) % TURN_MS) / TURN_MS) * 360;
			const place = sectors ? 360 : 360 / petals.count;
			const left = place * Math.ceil((turned + 90) / place) - turned;
			petalNodes.forEach((node, i) => {
				turns[i].cancel();
				// It brakes evenly from the speed it had, so it takes twice the time.
				node.animate(
					{ rotate: [`${-left}deg`, "0deg"] },
					{ duration: (2 * left * TURN_MS) / 360, easing: "cubic-bezier(0.333, 0.667, 0.667, 1)" }
				);
			});
		};
	}, [spin]);

	return (
		<span
			ref={badge}
			className={`bloom-badge bloom-badge--${tone}`}
			role={label ? "img" : undefined}
			aria-label={label}
			aria-hidden={label ? undefined : true}
			style={
				{
					"--a": paint.main,
					"--b": paint.soft,
					"--petal": `${360 / petals.count}deg`
				} as React.CSSProperties
			}
		>
			{/* The shadow is drawn, not computed: a filter is one more pass of the graphics card
			    for each flower and frame of the lens. Apart from the flower, which web/flower.ts
			    draws the same way. The petals turn, and it stays below. */}
			<svg className="bloom-badge-shadow" viewBox="0 0 100 100" aria-hidden="true">
				<g transform="translate(0 3.5)">
					<path className="bloom-badge-petals" d={petals.path} />
				</g>
			</svg>
			<svg viewBox="0 0 100 100" aria-hidden="true">
				<defs>
					<linearGradient id={`${id}p`} x1="0.15" y1="0" x2="0.85" y2="1">
						{paint.stops.map((color, i) => (
							<stop key={i} offset={i / (paint.stops.length - 1)} stopColor={color} />
						))}
					</linearGradient>
					<radialGradient id={`${id}s`} cx="0.3" cy="0.18" r="0.75">
						<stop stopColor="#fff" stopOpacity={tone === "night" ? 0.16 : 0.42} />
						<stop offset="0.6" stopColor="#fff" stopOpacity="0" />
					</radialGradient>
					<linearGradient id={`${id}r`} x1="0" y1="0" x2="0" y2="1">
						<stop stopColor="#fff" stopOpacity="0.65" />
						<stop offset="0.5" stopColor="#fff" stopOpacity="0.06" />
						<stop offset="1" stopOpacity="0.18" />
					</linearGradient>
					<clipPath id={`${id}c`}>
						<path className="bloom-badge-petals" d={petals.path} />
					</clipPath>
				</defs>
				{/* The light stays put while the petals turn under it. */}
				<g clipPath={`url(#${id}c)`}>
					{sectors ? (
						<g className="bloom-badge-petals">
							{colors.map((color, i) => {
								const point = (turn: number) => {
									const angle = (2 * Math.PI * (turn - 0.5)) / colors.length - Math.PI / 2;
									return `${50 + 99 * Math.cos(angle)} ${50 + 99 * Math.sin(angle)}`;
								};
								return (
									<path
										key={color}
										d={`M50 50L${point(i)}A99 99 0 0 1 ${point(i + 1.02)}Z`}
										fill={color}
									/>
								);
							})}
						</g>
					) : (
						<rect width="100" height="100" fill={`url(#${id}p)`} />
					)}
					<rect width="100" height="100" fill={`url(#${id}s)`} />
				</g>
				<path
					className="bloom-badge-petals"
					d={petals.path}
					fill="none"
					stroke={`url(#${id}r)`}
					strokeWidth="2"
				/>
			</svg>
			{app ? (
				<svg className="bloom-badge-symbol" viewBox="0 0 24 24" aria-hidden="true">
					{app.symbol}
				</svg>
			) : icon ? (
				<img className="bloom-badge-real" src={icon} alt="" draggable={false} />
			) : (
				<svg className="bloom-badge-symbol" viewBox="0 0 24 24" aria-hidden="true">
					<text
						x="12"
						y="12.5"
						textAnchor="middle"
						dominantBaseline="central"
						fill="var(--a)"
						fontSize="19"
						fontWeight="800"
					>
						{own!.letter}
					</text>
				</svg>
			)}
			{dot && <span className="bloom-badge-dot" />}
		</span>
	);
});
