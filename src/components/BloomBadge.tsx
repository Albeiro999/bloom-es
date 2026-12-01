import { useId } from "react";
import {
	Activity,
	Archive,
	Box,
	Calculator,
	CalendarCheck,
	Camera,
	Clock,
	Code2,
	Database,
	Disc,
	FileText,
	Folder,
	Gamepad2,
	Globe,
	HardDrive,
	Image as ImageIcon,
	Mail,
	MessageCircle,
	Mouse,
	Music,
	NotebookPen,
	Play,
	Presentation,
	Settings,
	Sheet,
	ShoppingBag,
	Sparkles,
	Terminal,
	Trash2,
	Video,
	Wallpaper,
	type LucideIcon
} from "lucide-react";
import type { BloomGlyph, BloomIconName } from "../bloomGlyphs";

const ICONS: Record<BloomIconName, LucideIcon> = {
	Activity,
	Archive,
	Box,
	Calculator,
	CalendarCheck,
	Camera,
	Clock,
	Code2,
	Database,
	Disc,
	FileText,
	Folder,
	Gamepad2,
	Globe,
	HardDrive,
	Image: ImageIcon,
	Mail,
	MessageCircle,
	Mouse,
	Music,
	NotebookPen,
	Play,
	Presentation,
	Settings,
	Sheet,
	ShoppingBag,
	Sparkles,
	Terminal,
	Trash2,
	Video,
	Wallpaper
};

// Flower silhouette r(θ) = R·(1 + a·cos(nθ)) in a 100x100 box, sampled and
// joined with a closed Catmull-Rom spline so the lobes come out soft.
function flowerPath(): string {
	const lobes = 10;
	const depth = 0.075;
	const samples = 80;
	const radius = 47 / (1 + depth);
	const pts = Array.from({ length: samples }, (_, i) => {
		const theta = (2 * Math.PI * i) / samples;
		const r = radius * (1 + depth * Math.cos(lobes * theta));
		return [50 + r * Math.cos(theta), 50 + r * Math.sin(theta)];
	});
	const f = (n: number) => n.toFixed(2);
	let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
	for (let i = 0; i < samples; i++) {
		const p0 = pts[(i - 1 + samples) % samples];
		const p1 = pts[i];
		const p2 = pts[(i + 1) % samples];
		const p3 = pts[(i + 2) % samples];
		const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
		const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
		d += `C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
	}
	return `${d}Z`;
}

// Computed once at load, shared by every badge.
const FLOWER_PATH = flowerPath();
const INK = "#1b1d22";

interface BloomBadgeProps {
	glyph: BloomGlyph;
	/** Accessible name; the badge is decorative when omitted. */
	label?: string;
	/** Small marker in the corner (e.g. a Recycle Bin with items). */
	dot?: boolean;
}

/** Minimal Bloom-style app icon: light silver flower silhouette with a dark symbol. Sized by CSS. */
export function BloomBadge({ glyph, label, dot }: BloomBadgeProps) {
	const gradientId = useId();
	const shineId = useId();
	const Icon = glyph.kind === "icon" ? ICONS[glyph.icon] : null;
	return (
		<span
			className="bloom-badge"
			role={label ? "img" : undefined}
			aria-label={label}
			aria-hidden={label ? undefined : true}
		>
				<svg
					className="bloom-badge-bg"
					viewBox="0 0 100 100"
					aria-hidden="true"
					style={{ overflow: "visible", filter: "drop-shadow(0 1px 1.5px rgba(0,0,0,0.45))" }}
				>
					<defs>
						<linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
							<stop offset="0" stopColor="#f5f6f8" />
							<stop offset="1" stopColor="#c3c7cf" />
						</linearGradient>
						<radialGradient id={shineId} cx="0.33" cy="0.27" r="0.5">
							<stop offset="0" stopColor="#fff" stopOpacity="0.55" />
							<stop offset="1" stopColor="#fff" stopOpacity="0" />
						</radialGradient>
					</defs>
					<path d={FLOWER_PATH} fill={`url(#${gradientId})`} />
					<path d={FLOWER_PATH} fill={`url(#${shineId})`} />
					<path
						d={FLOWER_PATH}
						fill="none"
						stroke="rgba(0,0,0,0.18)"
						strokeWidth="0.75"
						vectorEffect="non-scaling-stroke"
					/>
					{glyph.kind === "monogram" && (
						<text
							x="50"
							y="51"
							textAnchor="middle"
							dominantBaseline="central"
							fill={INK}
							fontSize="52"
							fontWeight="800"
						>
							{glyph.letter}
						</text>
					)}
					{dot && (
						<circle
							cx="80"
							cy="20"
							r="11"
							fill="#ff3b30"
							stroke="#fff"
							strokeWidth="1"
							vectorEffect="non-scaling-stroke"
						/>
					)}
				</svg>
				{Icon && (
					<Icon
						className="bloom-badge-glyph"
						color={INK}
						strokeWidth={2.4}
					strokeLinecap="round"
					strokeLinejoin="round"
					aria-hidden="true"
				/>
			)}
		</span>
	);
}
