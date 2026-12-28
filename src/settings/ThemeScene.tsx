import type { ReactNode } from "react";

/**
 * The place each theme is named after, as a small travel poster. Its glass,
 * text and accent come from CSS (--glass, --ink, --accent), so the Island and
 * the Dock on it look as they will.
 */
const SCENES: Record<string, ReactNode> = {
	uyuni: (
		<>
			<linearGradient id="scene-uyuni" x2="0" y2="1">
				<stop stopColor="#7fb2d4" />
				<stop offset="0.48" stopColor="#e3f0f7" />
				<stop offset="0.49" stopColor="#cfe2ee" />
				<stop offset="1" stopColor="#fff" />
			</linearGradient>
			<path fill="url(#scene-uyuni)" d="M0 0h120v72H0z" />
			<circle cx="96" cy="21" r="9" fill="#fff" opacity="0.35" />
			<circle cx="96" cy="21" r="4.2" fill="#fff" />
			<path
				fill="#7795b4"
				d="M0 35V32.4L9 31l8-4.6 6-2.4 4.4.4 5.8 3.4 9 4.4 12-.6 11 1.3 14-1.6 13 1.2 12-1.8L120 32.6V35z"
			/>
			<path
				fill="#7795b4"
				opacity="0.22"
				d="M0 35v2.6L9 39l8 4.6 6 2.4 4.4-.4 5.8-3.4 9-4.4 12 .6 11-1.3 14 1.6 13-1.2 12 1.8 15.8-1.7V35z"
			/>
			<path
				fill="none"
				stroke="#9fbdd3"
				strokeWidth="0.7"
				d="M7.9 68.9L29.8 55.6M7.9 68.9L15.6 76.9L47.2 67.4L49.3 57.3M47.2 67.4L63.2 81.2L77.7 71.1L71.3 57.7M77.7 71.1L110.7 82.3L118.2 72.5L88.9 55.5M118.2 72.5M6.5 52.6L19.7 48.6M6.5 52.6L4.4 57.4L24.1 54L31.9 49.3M24.1 54L29.8 55.6L42.1 52.5L45.9 49.7M42.1 52.5L49.3 57.3L60.2 53.2L60.4 49.7M60.2 53.2L71.3 57.7L77.7 54.4L72.5 48.7M77.7 54.4L88.9 55.5L99.4 54.7L88.1 49.3M99.4 54.7L110.9 55.6L111.6 53L101.4 48.7M111.6 53M1.9 48.1L15 45.2M1.9 48.1L3.3 49.4L15.4 48.1L25.4 45.3M15.4 48.1L19.7 48.6L29.1 47.8L33.5 45.5M29.1 47.8L31.9 49.3L42 48L45.4 45.2M42 48L45.9 49.7L54.5 47.5L55.9 45.2M54.5 47.5L60.4 49.7L66.8 47.8L65.2 45.1M66.8 47.8L72.5 48.7L79.9 47.9L75.2 45.6M79.9 47.9L88.1 49.3L91.7 48.2L84 45.1M91.7 48.2L101.4 48.7L102.8 47.4L96.6 45.4M102.8 47.4L116.1 49.6L114.6 47.4L104.6 45.2M114.6 47.4M126.4 47.4L117.5 45.5M126.4 47.4M-6.4 44.6L2.5 43.4M-6.4 44.6L-5.6 45.3L3.7 44.7L11.2 43.4M3.7 44.7L3.2 45.4L12.4 44.5L20.3 43.1M12.4 44.5L15 45.2L22.5 44.7L28.3 43.2M22.5 44.7L25.4 45.3L31.5 44.6L35.7 43.2M31.5 44.6L33.5 45.5L41.4 44.9L42.9 43.4M41.4 44.9L45.4 45.2L51 44.3L52.5 43.4M51 44.3L55.9 45.2L60.5 44.7L59.3 43.2M60.5 44.7L65.2 45.1L69.2 44.4L67.9 43.5M69.2 44.4L75.2 45.6L79.6 44.8L75.8 43.3M79.6 44.8L84 45.1L88.8 44.7L83.5 43.2M88.8 44.7L96.6 45.4L98.2 44.9L91.8 43.2M98.2 44.9L104.6 45.2L107.5 44.6L100.2 43.3M107.5 44.6L117.5 45.5L116.2 44.6L109.9 43.4M116.2 44.6L127.4 45.5L125.2 44.4L117.9 43.4M125.2 44.4M-3.5 42.6L2 41.9M-3.5 42.6L-3.7 43.2L1.5 42.9L9.4 41.9M1.5 42.9L2.5 43.4L11.3 42.6L16.3 41.9M11.3 42.6L11.2 43.4L18.1 42.8L22.9 41.8M18.1 42.8L20.3 43.1L25.3 42.9L29.8 41.7M25.3 42.9L28.3 43.2L34 42.6L37 41.8M34 42.6L35.7 43.2L42.1 42.6L43.6 41.8M42.1 42.6L42.9 43.4L47.9 42.8L49.7 41.7M47.9 42.8L52.5 43.4L56.4 42.8L57.3 41.8M56.4 42.8L59.3 43.2L64.1 42.8L63.1 42M64.1 42.8L67.9 43.5L70.9 42.7L69.7 41.8M70.9 42.7L75.8 43.3L79.4 42.9L77.1 41.8M79.4 42.9L83.5 43.2L86 42.7L84.1 41.9M86 42.7L91.8 43.2L94.1 42.6L89.9 41.8M94.1 42.6L100.2 43.3L101.5 42.6L97.3 41.9M101.5 42.6L109.9 43.4L110.1 42.8L103.8 41.9M110.1 42.8L117.9 43.4L116.5 42.7L109.3 41.7M116.5 42.7L125.4 43.3L124.5 42.7L117.7 42M124.5 42.7M-4.6 41.6L-5.2 41.9L1 41.6L2 41.9L10.3 41.4L9.4 41.9L15.3 41.5L16.3 41.9L22.4 41.4L22.9 41.8L27 41.6L29.8 41.7L34.2 41.6L37 41.8L40.7 41.6L43.6 41.8L47.5 41.4L49.7 41.7L54.1 41.4L57.3 41.8L60.6 41.6L63.1 42L66.1 41.4L69.7 41.8L72.5 41.5L77.1 41.8L78.8 41.4L84.1 41.9L86.2 41.6L89.9 41.8L92.7 41.6L97.3 41.9L97.8 41.4L103.8 41.9L104.5 41.5L109.3 41.7L110.6 41.5L117.7 42L117.7 41.6L123.5 41.9L125.7 41.6"
			/>
		</>
	),
	illimani: (
		<>
			<linearGradient id="scene-illimani" x2="0" y2="1">
				<stop stopColor="#152238" />
				<stop offset="0.5" stopColor="#456493" />
				<stop offset="0.8" stopColor="#c3b3c9" />
			</linearGradient>
			<path fill="url(#scene-illimani)" d="M0 0h120v72H0z" />
			<path
				fill="#fff"
				d="M9 13h.9v.9H9zM22 20h.7v.7H22zM17 7h.7v.7H17zM103 9h.9v.9H103zM111 19h.7v.7H111zM95 16h.6v.6H95zM30 11h.6v.6H30z"
			/>
			<path
				fill="#f5f8fd"
				d="M-2 57L6 52l7-2 7-4 4-4 6-10 5-6 5.5-5 3 1 3.5 3.4 3 .5 6 .2 3.5-3.5 2.5-.5 3 1 4.5 3 3-3.2 2.5-3 3.5-3 3 2.5 4 4.5 3.5.8 3.5 4 4.5 2.4 5 5.5 4 1.8 6 6 4 1.5 6 4V72H-2z"
			/>
			<path
				fill="#8fa8cd"
				d="M40.5 21l3 1 3.5 3.4 3 .5 6 .2 3.5-3.5 2.5-.5-1 6-3 3 2 5-5-3-3 6-3-7-3 2-1 7-3-8-3 4 1-8zM62 22.1l3 1 4.5 3-1.5 5-2-2-1 8-3-6-1 3zM78 16.9l3 2.5 4 4.5 3.5.8 3.5 4 4.5 2.4 5 5.5 4 1.8 6 6 4 1.5 6 4V58l-14-4-6 1-5-9-3 4-4-11-3 5-3-10-3 3 1-11-3 4z"
			/>
			<path
				fill="#2a3b5e"
				d="M-2 58l9-5 8 1 7-5 9 4 8-3 9 5 9-4 10 4 9-5 9 4 8-3 10 5 9-2 10 5v13H-2z"
			/>
			<path fill="#0f1930" d="M-2 63l12-3 13 2 14-3 16 3 15-2 17 2 14-3 13 3 12-2v14H-2z" />
			<path
				fill="#ffd089"
				d="M5 64h1v1H5zM9 67h1v1H9zM13 63.5h1v1h-1zM17 66h1v1h-1zM21 69h1v1h-1zM12 69.5h1v1h-1zM24 65h1v1h-1zM95 65h1v1h-1zM99 68h1v1h-1zM103 64h1v1h-1zM107 67h1v1h-1zM111 63.5h1v1h-1zM114 69h1v1h-1zM98 71h1v1h-1z"
			/>
		</>
	),
	titicaca: (
		<>
			<linearGradient id="scene-titicaca" x2="0" y2="1">
				<stop stopColor="#0d3f66" />
				<stop offset="0.42" stopColor="#8cc7e2" />
				<stop offset="0.43" stopColor="#2d86b3" />
				<stop offset="1" stopColor="#072b47" />
			</linearGradient>
			<path fill="url(#scene-titicaca)" d="M0 0h120v72H0z" />
			<path fill="#f3f9fd" d="M58 30.5l5-3.5 4 1.5 5-4 5 3 4-2 6 3.5 5-3 7 3 5-2 6 2 10-1v2.5z" />
			<path fill="#2a6b67" d="M-2 30.5V27l7-3 9-2.5 8 1.5 8 3 9 4.5z" />
			<path
				fill="none"
				stroke="#a9dcf0"
				strokeWidth="0.8"
				strokeLinecap="round"
				d="M8 36h14M30 34.5h9M46 38h16M4 43h9M20 46h18M50 45h8M101 35h13M108 41h9M9 53h17M36 52h10M96 53h15M4 62h12M102 63h14"
			/>
			<path fill="#f6d98f" d="M79 25.5c5 1.5 10 1.5 14.5 0L92 39H80z" />
			<path
				fill="none"
				stroke="#c99a45"
				strokeWidth="0.6"
				d="M83.5 26.6L83 39M88.5 26.6L88.7 39M79.5 30h13.5M79.7 34.5h13"
			/>
			<path
				fill="#dfa63f"
				d="M67 35.5c.5 7 7 11.5 19 11.5s18.5-4.5 19-11.5c-3.5 4-9.5 5.5-19 5.5S70.5 39.5 67 35.5z"
			/>
			<path
				fill="none"
				stroke="#8f5f19"
				strokeWidth="0.7"
				d="M75 40.3l-1.5 4.2M81 41l-.5 5.6M91 41l.5 5.6M97 40.3l1.5 4.2"
			/>
			<path
				fill="none"
				stroke="#dfa63f"
				opacity="0.55"
				strokeWidth="1"
				strokeLinecap="round"
				d="M76 50h20M81 53h9"
			/>
		</>
	),
	yungas: (
		<>
			<linearGradient id="scene-yungas" x2="0" y2="1">
				<stop stopColor="#a9cdb4" />
				<stop offset="0.6" stopColor="#eef6ec" />
			</linearGradient>
			<path fill="url(#scene-yungas)" d="M0 0h120v72H0z" />
			<path
				fill="#9cc3a6"
				d="M-2 34l12-9 9 5 13-13 12 11 10-6 14 11 12-14 13 10 11-6 18 14v35H-2z"
			/>
			<path fill="#5f9c72" d="M-2 45l14-13 10 7 9-5 15 12 14-10 13 9 14-14 11 9 9-5 15 12v25H-2z" />
			<path
				fill="#f3faf2"
				opacity="0.6"
				d="M-2 47c14-4 22 2 34 0s20-5 34-2 26 2 56-2v8c-24 5-40 2-56 1s-24 4-38 3-18-2-30 0z"
			/>
			<path
				fill="#2f7044"
				d="M-2 58l13-11 12 7 10-6 13 10 16-7 13 6 12-11 10 7 11-6 14 11v14H-2z"
			/>
			<path
				fill="#f3faf2"
				opacity="0.35"
				d="M-2 60c16-3 30 1 44 0s30-4 46-1 22 1 34 0v5c-20 3-34 0-50 1s-40 3-74 1z"
			/>
			<path fill="#133b22" d="M-2 68l10-5 12 3 12-4 14 6 14-3 16 4 14-6 12 4 10-4 10 4v8H-2z" />
			<path
				fill="none"
				stroke="#133b22"
				strokeWidth="1.3"
				strokeLinecap="round"
				d="M15 66c-.5-8 0-13 1.5-18m0 0c-3-3-7-3-9.5 0m9.5 0c-4-.5-7 1.5-8 5m8-5c1-4 5-5 8-3m-8 3c4-1 7 1 8 4.5m-8-4.5c1.5 2 1.5 4 .5 6M106 66c.5-6 0-10-1-14m0 0c2.5-3 6-3 8.5-.5m-8.5.5c3.5 0 6 2 6.5 5m-6.5-5c-1-3.5-4.5-4.5-7-2.5m7 2.5c-3.5-.5-6 1-7 4"
			/>
		</>
	),
	colorada: (
		<>
			<linearGradient id="scene-colorada" x2="0" y2="1">
				<stop stopColor="#f08aa0" />
				<stop offset="0.46" stopColor="#ffe3cf" />
				<stop offset="0.47" stopColor="#e2587c" />
				<stop offset="1" stopColor="#7d0f3a" />
			</linearGradient>
			<path fill="url(#scene-colorada)" d="M0 0h120v72H0z" />
			<path
				fill="#a4566c"
				d="M-2 33v-4l12-4 10-7 7-1.5 9 5 11 6.5 12-2 13 2 12-6 9-2.5 8 3 10 5 11 1.5V33z"
			/>
			<path
				fill="#ffeee6"
				opacity="0.8"
				d="M20 18l7-1.5 6 3.3-4 .7-2 2-3-1.7-3 1zM84 21l9-2.5 5 1.9-4 1.6-3-.5-2 1.5z"
			/>
			<path
				fill="#fff4ee"
				d="M-2 33.5c20-1.5 34 .5 50 0s30-1 74 0v1.5c-22 1-44 .2-62 .3S16 36-2 35z"
			/>
			<path
				fill="#fff4ee"
				opacity="0.75"
				d="M58 40c12-1.6 26-1 40 .3-10 1.6-30 1.7-40-.3zM-2 47c9-1.5 18-1 24 .4-8 1.3-17 1.2-24 .6z"
			/>
			<path
				fill="none"
				stroke="#ff9db3"
				strokeWidth="0.8"
				strokeLinecap="round"
				opacity="0.7"
				d="M30 44h12M70 47h15M8 55h14M44 53h20M96 50h14M76 58h12M30 62h10M100 64h12"
			/>
			<g id="scene-flamingo" fill="none" strokeLinecap="round" strokeLinejoin="round">
				<path stroke="#ffb3bf" strokeWidth="0.8" d="M96.5 49V62M99.5 49l1 6-1.5 7" />
				<path
					fill="#ffe9ea"
					d="M90 47.5c1-4 6-6.5 11-4.5 2 .8 4 2.5 5.5 4.5-3 .2-5 .5-7.5 1.6-3.5 1.5-8 1.2-9-1.6z"
				/>
				<path fill="#ff7d97" d="M97 44.5c3.5-.7 7 .7 9.5 3-3 .2-5 .5-7.5 1.6-2-.8-3-2.7-2-4.6z" />
				<path
					stroke="#ffe9ea"
					strokeWidth="1.5"
					d="M91.5 46.5c-3-2.5-1-5.5-2-8.5-.7-2-2.5-2.5-4-1.5"
				/>
				<path stroke="#3b1220" strokeWidth="1.3" d="M85 37l-1 1.6" />
			</g>
			<use href="#scene-flamingo" transform="translate(-43.5 10) scale(.72)" />
		</>
	),
	tiwanaku: (
		<>
			<linearGradient id="scene-tiwanaku" x2="0" y2="1">
				<stop stopColor="#6d3517" />
				<stop offset="0.75" stopColor="#ffd58c" />
			</linearGradient>
			<radialGradient id="scene-tiwanaku-sun">
				<stop stopColor="#fffbe6" />
				<stop offset="0.3" stopColor="#ffe9a8" />
				<stop offset="1" stopColor="#ffce7a" stopOpacity="0" />
			</radialGradient>
			<path fill="url(#scene-tiwanaku)" d="M0 0h120v72H0z" />
			<circle cx="60" cy="47" r="42" fill="url(#scene-tiwanaku-sun)" />
			<path fill="#a5672f" d="M-2 56l14-3 16 1.5 14-2h36l14 2 16-2 14 3v18H-2z" />
			<path fill="#4a2711" d="M-2 60l30-2h64l30 2v12H-2z" />
			<path fill="#7b4a22" d="M31 23.5l57-1.5.5 37H67V38H53v21H31.5z" />
			<path fill="#9d6533" d="M31 23.5l57-1.5v2.5l-57 1.5z" />
			<path fill="#5b3315" d="M67 38v21h2.5V36H50.5v23H53V38zM88 22l3 1.2.5 35.8h-3z" />
			<path fill="#c08a4c" d="M56 26.5h8V33h-8z" />
			<path fill="#5b3315" d="M58 28.3h1.3v1.3H58zM60.7 28.3H62v1.3h-1.3zM58.5 31h3v.8h-3z" />
			<path
				fill="none"
				stroke="#b98147"
				strokeWidth="1.7"
				strokeDasharray="2 1.2"
				d="M35 28h19M35 31h19M66.5 27.5H85M66.5 30.5H85"
			/>
			<path fill="none" stroke="#5b3315" strokeWidth="0.7" d="M74 22.3l1.5 6-1.5 4 1.5 5" />
		</>
	)
};

/** Petals of the "Bloom" scene, from the outside in: angle, length and color. */
const PETALS: [number, number, string][] = [
	[-84, 122, "#2447d8"],
	[84, 122, "#e2557f"],
	[-66, 108, "#2f63f2"],
	[66, 108, "#c64bb0"],
	[-48, 96, "#4a7dff"],
	[48, 96, "#a04ede"],
	[-30, 84, "#6f8dff"],
	[30, 84, "#8a62f5"],
	[-11, 74, "#93a3ff"],
	[11, 74, "#a48bff"]
];

function Bloom() {
	return (
		<>
			<path fill="#0a0c14" d="M0 0h244v72H0z" />
			{PETALS.map(([angle, length, color]) => (
				<path
					key={angle}
					fill={color}
					opacity="0.62"
					transform={`translate(122 82) rotate(${angle}) scale(${length / 100})`}
					d="M0 0C-34-28-27-100 0-100S34-28 0 0z"
				/>
			))}
		</>
	);
}

/** The user's own look has no place: its color, out of focus. */
function Own() {
	return (
		<>
			<path fill="color-mix(in srgb, var(--accent) 34%, #14161d)" d="M0 0h120v72H0z" />
			<circle cx="22" cy="58" r="34" fill="color-mix(in srgb, var(--accent) 62%, #14161d)" />
			<circle
				cx="98"
				cy="16"
				r="30"
				fill="color-mix(in srgb, var(--accent) 70%, #fff)"
				opacity="0.55"
			/>
			<circle cx="84" cy="62" r="20" fill="var(--accent)" opacity="0.7" />
		</>
	);
}

/** The Island and the Dock over the place, with the glass of the theme. */
function Glass({ x }: { x: number }) {
	return (
		<g transform={`translate(${x})`}>
			<path
				fill="var(--glass)"
				d="M-26 0c1.7 0 3 1.3 3 3v2a6 6 0 0 0 6 6h34a6 6 0 0 0 6-6V3c0-1.7 1.3-3 3-3z"
			/>
			<path fill="var(--ink)" d="M-7 4h14a1.5 1.5 0 0 1 0 3H-7a1.5 1.5 0 0 1 0-3z" />
			<circle cx="-15" cy="5.5" r="1.6" fill="var(--accent)" />
			<circle cx="15" cy="5.5" r="1.6" fill="var(--ink)" opacity="0.55" />
			<path
				fill="var(--glass)"
				d="M-35 72c1.7 0 3-1.3 3-3v-4a6 6 0 0 1 6-6h52a6 6 0 0 1 6 6v4c0 1.7 1.3 3 3 3z"
			/>
			{[-22, -11, 0, 11, 22].map((at) => (
				<rect
					key={at}
					x={at - 3.5}
					y="61.5"
					width="7"
					height="7"
					rx="2.2"
					fill={at === -22 ? "var(--accent)" : "var(--ink)"}
					opacity={at === -22 ? 1 : 0.82}
				/>
			))}
		</g>
	);
}

/** A small picture of the desktop with a theme on. */
export function ThemeScene({ id }: { id: string }) {
	// Bloom's is wider; in a narrow card only its middle shows.
	const width = id === "bloom" ? 244 : 120;
	return (
		<svg
			className="theme-scene"
			viewBox={`0 0 ${width} 72`}
			preserveAspectRatio="xMidYMid slice"
			aria-hidden="true"
		>
			<g className="theme-scene-place">{id === "bloom" ? <Bloom /> : (SCENES[id] ?? <Own />)}</g>
			<Glass x={width / 2} />
		</svg>
	);
}
