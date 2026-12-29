import type { ReactNode } from "react";
import type { HudLayoutId, HudMeter } from "../hudLayout";

const LEVEL = "var(--bloom-accent, #007aff)";
const EMPTY = "rgb(255 255 255 / 0.22)";

const bar = (x: number, y: number, width: number, height: number, fill = LEVEL) => (
	<rect
		key={`${x}-${y}-${fill}`}
		x={x}
		y={y}
		width={width}
		height={height}
		rx={Math.min(width, height) / 2}
		fill={fill}
	/>
);

/** Where each shape of the bars comes out of the screen. */
const LAYOUTS: Record<HudLayoutId, ReactNode> = {
	"side-reflective": [bar(4, 9, 6, 22, EMPTY), bar(4, 17, 6, 14)],
	"horizontal-pill": [bar(17, 28, 30, 6, EMPTY), bar(17, 28, 19, 6)],
	"radial-dial": (
		<g fill="none" strokeWidth={3.5} strokeLinecap="round">
			<path d="M25.6 26.4a9 9 0 1 1 12.8 0" stroke={EMPTY} />
			<path d="M25.6 26.4a9 9 0 0 1 6.4-15.4" stroke={LEVEL} />
		</g>
	),
	hairline: [bar(2, 9, 2, 22, EMPTY), bar(2, 17, 2, 14)],
	"island-unified": (
		<>
			<path d="M16 1h32v5a5 5 0 0 1-5 5H21a5 5 0 0 1-5-5z" fill={EMPTY} />
			{bar(21, 4.5, 14, 3)}
		</>
	)
};

export const LayoutSample = ({ layout }: { layout: HudLayoutId }) => (
	<svg className="hud-sample" viewBox="0 0 64 40">
		<rect x={1} y={1} width={62} height={38} rx={5} fill="none" stroke={EMPTY} />
		{LAYOUTS[layout]}
	</svg>
);

/** How each meter fills up, at two thirds. */
const METERS: Record<HudMeter, ReactNode> = {
	fluid: [bar(6, 16, 52, 8, EMPTY), bar(6, 16, 34, 8)],
	"steps-16": Array.from({ length: 16 }, (_, i) =>
		bar(5 + i * 3.4, 15, 2.2, 10, i < 10 ? LEVEL : EMPTY)
	),
	"dot-matrix": Array.from({ length: 33 }, (_, i) =>
		bar(6 + (i % 11) * 4.8, 14 + Math.floor(i / 11) * 4.8, 2.6, 2.6, i % 11 < 7 ? LEVEL : EMPTY)
	),
	thermal: (
		<>
			<linearGradient id="hud-sample-heat">
				<stop stopColor="#64d2ff" />
				<stop offset={0.5} stopColor="#32d74b" />
				<stop offset={1} stopColor="#ff9f0a" />
			</linearGradient>
			{bar(6, 16, 52, 8, EMPTY)}
			{bar(6, 16, 40, 8, "url(#hud-sample-heat)")}
		</>
	)
};

export const MeterSample = ({ meter }: { meter: HudMeter }) => (
	<svg className="hud-sample" viewBox="0 0 64 40">
		{METERS[meter]}
	</svg>
);
