import { memo, useEffect, useId, useRef, useSyncExternalStore, type ReactNode } from "react";
import { useIconColors } from "../bloomIcons/iconColors";
import type { BloomLook } from "../bloomIcons/match";
import { PETALS } from "../bloomIcons/petals";
import { formOf, toneOf, type BloomIconFinish, type FlowerForm } from "../dockIconStyle";
import { subscribeSetting } from "../hooks/settingsBus";
import { LOOK_KEYS, formOfLook, readRecipe, savedSetting } from "../lookEngine";
import { motionReduced } from "../motion";
import "./BloomBadge.css";

interface BloomBadgeProps {
	look: BloomLook;
	/** Real icon of a program outside the catalog: gives the flower its colors
	 * and sits in the middle of it. */
	icon?: string | null;
	tone?: BloomIconFinish;
	/** For a sample: drawn like this, whatever the look in use says. */
	form?: FlowerForm;
	/** Accessible name; the badge is decorative when omitted. */
	label?: string;
	/** Small marker in the corner (e.g. a Recycle Bin with items). */
	dot?: boolean;
	/** The petals turn while the program opens. */
	spin?: boolean;
}

/** One turn of the petals while a program opens, in ms. */
const TURN_MS = 1200;

// --- The look in use: one for all the badges of the window ---

const PLAIN: FlowerForm = { finish: "color", shape: "natural", depth: 1 };
const badges = new Set<() => void>();
let inUse: FlowerForm | undefined;
let unfollow = () => {};

const formInUse = () => (inUse ??= formOfLook(readRecipe()));

function refresh() {
	const next = formOfLook(readRecipe());
	if (
		inUse &&
		next.finish === inUse.finish &&
		next.shape === inUse.shape &&
		next.depth === inUse.depth
	)
		return;
	inUse = next;
	badges.forEach((redraw) => redraw());
}

function follow(redraw: () => void) {
	if (!badges.size) {
		refresh();
		const stops = LOOK_KEYS.map((key) => subscribeSetting(key, refresh));
		document.addEventListener("pointermove", leanToPointer, { passive: true });
		unfollow = () => {
			stops.forEach((stop) => stop());
			document.removeEventListener("pointermove", leanToPointer);
		};
	}
	badges.add(redraw);
	return () => {
		badges.delete(redraw);
		if (!badges.size) unfollow();
	};
}

/** Whether the flower under the pointer leans towards it. */
export const LIVING_KEY = "bloom-flower-living";
let leaning: HTMLElement | null = null;

/** The petals and the symbol are two planes that part a little, and the light slides over them. */
function leanToPointer({ target, clientX, clientY }: PointerEvent) {
	const place =
		target instanceof Element && savedSetting(LIVING_KEY) === "true"
			? target.closest(".bloom-badge, .dock-icon-wrapper")
			: null;
	const badge = place?.matches(".bloom-badge")
		? (place as HTMLElement)
		: (place?.querySelector<HTMLElement>(":scope > .dock-icon > .bloom-badge") ?? null);
	if (leaning !== badge) {
		leaning?.removeAttribute("data-living");
		leaning = badge && !motionReduced() ? badge : null;
		leaning?.setAttribute("data-living", "");
	}
	if (!leaning) return;
	const { left, top, width, height } = leaning.getBoundingClientRect();
	const lean = (at: number, start: number, size: number) =>
		Math.max(-1, Math.min(1, ((at - start) / size) * 2 - 1)).toFixed(2);
	leaning.style.setProperty("--lean-x", lean(clientX, left, width));
	leaning.style.setProperty("--lean-y", lean(clientY, top, height));
}

// --- The materials ---

interface Paint {
	/** The gradient of the petals. */
	stops: readonly string[];
	/** The two inks of the symbol. */
	main: string;
	soft: string;
	/** How strong the light that falls on it is. */
	gloss?: number;
	/** What only this material has: inside the petals, and in place of the usual rim. */
	inside?: ReactNode;
	rim?: ReactNode;
}

/** A line along the petals, moved: a stroke of light or shade on one side of the relief. */
const Relief = ({ d, by, width, ink }: { d: string; by: number; width: number; ink: string }) => (
	<g transform={`translate(0 ${by})`}>
		<path className="bloom-badge-petals" d={d} fill="none" stroke={ink} strokeWidth={width} />
	</g>
);

const PAINTS: Record<
	BloomIconFinish,
	(colors: readonly string[], ink: string, d: string, id: string) => Paint
> = {
	color: (stops, ink) => ({
		stops,
		main: ink,
		// The soft ink is opaque, so it shows both on the petals and on the main ink.
		soft: `color-mix(in srgb, ${ink} 58%, ${stops[stops.length - 1]})`
	}),
	porcelain: ([light, ...rest]) => ({
		stops: ["#fff", "#d3d7de"],
		main: rest[rest.length - 1] ?? light,
		soft: light
	}),
	night: ([light]) => ({
		stops: ["#363942", "#15171b"],
		// Lifted a little: the grey brands would sink into the dark petals.
		main: `color-mix(in srgb, ${light} 78%, #fff)`,
		soft: `color-mix(in srgb, ${light} 52%, #1d1f25)`,
		gloss: 0.16
	}),
	silver: () => ({ stops: ["#f5f6f8", "#c3c7cf"], main: "#1b1d22", soft: "#7f848e" }),
	/** Thick and clear: the light enters from above and gathers at the bottom. */
	"liquid-glass": (colors, ink, d, id) => ({
		stops: colors.map((color) => `rgb(from color-mix(in oklab, ${color} 88%, #fff) r g b / 0.78)`),
		main: ink,
		soft: `color-mix(in srgb, ${ink} 66%, ${colors[colors.length - 1]})`,
		gloss: 0.5,
		inside: (
			<>
				<radialGradient id={`${id}l`} cx="0.5" cy="1" r="0.55">
					<stop stopColor="#fff" stopOpacity="0.55" />
					<stop offset="1" stopColor="#fff" stopOpacity="0" />
				</radialGradient>
				<rect width="100" height="100" fill={`url(#${id}l)`} />
				<Relief d={d} by={3} width={3.4} ink="rgb(255 255 255 / 0.5)" />
			</>
		),
		rim: (
			<>
				<linearGradient id={`${id}t`} x1="0" y1="0" x2="0" y2="1">
					<stop stopColor="#fff" stopOpacity="0.95" />
					<stop offset="0.45" stopColor="#fff" stopOpacity="0.16" />
					<stop offset="1" stopColor="#fff" stopOpacity="0.6" />
				</linearGradient>
				<path
					className="bloom-badge-petals"
					d={d}
					fill="none"
					stroke={`url(#${id}t)`}
					strokeWidth="2.4"
				/>
			</>
		)
	}),
	/** A tube of light over black. The glow is three strokes, not a blur. */
	neon: ([light], _, d) => ({
		stops: ["#171a25", "#0a0b11"],
		main: `color-mix(in oklab, ${light} 45%, #fff)`,
		soft: `color-mix(in oklab, ${light} 82%, #0a0b11)`,
		gloss: 0.07,
		rim: [
			[11, 0.13, light],
			[6, 0.3, light],
			[2.4, 1, `color-mix(in oklab, ${light} 62%, #fff)`]
		].map(([width, opacity, ink]) => (
			<path
				key={width}
				className="bloom-badge-petals"
				d={d}
				fill="none"
				stroke={String(ink)}
				strokeOpacity={opacity}
				strokeWidth={width}
			/>
		))
	}),
	/** Two flat inks, as printed. */
	duotone: (colors) => {
		const [light, deep] = [colors[0], colors[colors.length - 1]];
		const petals = `color-mix(in oklab, ${light} 42%, #fff)`;
		return {
			stops: [petals, petals],
			main: `color-mix(in oklab, ${deep} 72%, #0c0d12)`,
			soft: `color-mix(in oklab, ${deep} 62%, ${light})`,
			gloss: 0,
			rim: <></>
		};
	},
	/** Glazed clay: matte, with its relief and the grain of the earth. */
	ceramic: (colors, _, d) => ({
		stops: colors.map((color) => `color-mix(in oklab, ${color} 52%, #ecdfca)`),
		// Engraved: the bottom of the cut is in the shade.
		main: `color-mix(in oklab, ${colors[colors.length - 1]} 46%, #1d130a)`,
		soft: `color-mix(in oklab, ${colors[colors.length - 1]} 74%, #4a3a28)`,
		gloss: 0.2,
		inside: (
			<>
				<path
					fill="none"
					stroke="#2a1d10"
					strokeOpacity="0.2"
					strokeWidth="1.5"
					strokeLinecap="round"
					d="M22 34h0M31 19h0M47 11h0M66 17h0M80 29h0M89 47h0M83 66h0M70 82h0M52 90h0M33 84h0M18 70h0M10 52h0M27 58h0M74 44h0M60 74h0M40 26h0"
				/>
				<Relief d={d} by={2.4} width={4} ink="rgb(255 255 255 / 0.5)" />
				<Relief d={d} by={-3} width={5} ink="rgb(40 24 8 / 0.22)" />
			</>
		),
		rim: <></>
	}),
	/** All of them in the accent of the theme, with the ink that reads on it. */
	adaptive: () => ({
		stops: ["color-mix(in oklab, var(--accent, #007aff) 90%, #fff)", "var(--accent, #007aff)"],
		main: "var(--accent-ink, #fff)",
		soft: "color-mix(in oklab, var(--accent-ink, #fff) 64%, var(--accent, #007aff))",
		gloss: 0.24
	}),
	/** A board of dots, lit towards the edge. */
	"mono-dot": (_, __, d, id) => ({
		stops: ["#1c1d20", "#111214"],
		main: "#fff",
		soft: "#8d9097",
		gloss: 0,
		inside: (
			<>
				<pattern id={`${id}d`} width="9.4" height="9.4" patternUnits="userSpaceOnUse">
					<circle cx="3.1" cy="3.1" r="1.9" fill="#fff" />
				</pattern>
				<radialGradient id={`${id}m`}>
					<stop offset="0.5" stopColor="#17181b" />
					<stop offset="1" stopColor="#17181b" stopOpacity="0" />
				</radialGradient>
				<rect width="100" height="100" fill={`url(#${id}d)`} opacity="0.62" />
				<rect width="100" height="100" fill={`url(#${id}m)`} />
			</>
		),
		rim: (
			<path
				className="bloom-badge-petals"
				d={d}
				fill="none"
				stroke="#fff"
				strokeOpacity="0.42"
				strokeWidth="2"
			/>
		)
	})
};

const BASE = { flower: PETALS.eight, dense: PETALS.sun };

/** Bloom-style app icon: every program is a flower of its own. Sized by CSS. */
export const BloomBadge = memo(function BloomBadge({
	look,
	icon,
	tone = "color",
	form,
	label,
	dot,
	spin
}: BloomBadgeProps) {
	const id = useId();
	const { app } = look;
	const own = look.app === null ? look : null;
	const found = useIconColors(own && icon);
	const colors = app?.colors ?? own?.colors ?? found ?? ["#aab2c0", "#69727f"];
	const inLook = useSyncExternalStore(follow, formInUse, () => PLAIN);
	const { shape, depth } = form ?? inLook;
	// The windows only know the four tones: the closest one stands for the finish of the look.
	const finish = form?.finish ?? (tone === toneOf(inLook.finish) ? inLook.finish : tone);
	const petals = formOf(PETALS[app?.petals ?? own!.petals], { shape, depth }, BASE);
	const paint = PAINTS[finish](colors, app?.ink ?? "#fff", petals.path, id);
	// Where the petals keep every color, the program with one for each keeps its sectors.
	const sectors = app?.sectors && paint.stops.length === colors.length;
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
			className={`bloom-badge bloom-badge--${finish}`}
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
						<stop stopColor="#fff" stopOpacity={paint.gloss ?? 0.42} />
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
										fill={paint.stops[i]}
									/>
								);
							})}
						</g>
					) : (
						<rect width="100" height="100" fill={`url(#${id}p)`} />
					)}
					{paint.inside}
					<rect width="100" height="100" fill={`url(#${id}s)`} />
				</g>
				{paint.rim ?? (
					<path
						className="bloom-badge-petals"
						d={petals.path}
						fill="none"
						stroke={`url(#${id}r)`}
						strokeWidth="2"
					/>
				)}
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
