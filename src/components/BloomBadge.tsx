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
	const depth = 0.06;
	const samples = 60;
	const radius = 49 / (1 + depth);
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

interface BloomBadgeProps {
	glyph: BloomGlyph;
	/** Accessible name; the badge is decorative when omitted. */
	label?: string;
	/** Small marker in the corner (e.g. a Recycle Bin with items). */
	dot?: boolean;
}

/** Minimal Bloom-style app icon: slate flower silhouette with a white symbol. Sized by CSS. */
export function BloomBadge({ glyph, label, dot }: BloomBadgeProps) {
	const gradientId = useId();
	const Icon = glyph.kind === "icon" ? ICONS[glyph.icon] : null;
	return (
		<span
			className="bloom-badge"
			role={label ? "img" : undefined}
			aria-label={label}
			aria-hidden={label ? undefined : true}
		>
			<svg className="bloom-badge-bg" viewBox="0 0 100 100" aria-hidden="true">
				<defs>
					<linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
						<stop className="bloom-badge-stop-top" offset="0" />
						<stop className="bloom-badge-stop-bottom" offset="1" />
					</linearGradient>
				</defs>
				<path d={FLOWER_PATH} fill={`url(#${gradientId})`} />
				{glyph.kind === "monogram" && (
					<text
						x="50"
						y="51"
						textAnchor="middle"
						dominantBaseline="central"
						fill="#fff"
						fontSize="46"
						fontWeight="700"
					>
						{glyph.letter}
					</text>
				)}
				{dot && <circle cx="80" cy="20" r="10" fill="#ff7a6b" />}
			</svg>
			{Icon && (
				<Icon
					className="bloom-badge-glyph"
					color="#fff"
					strokeWidth={2.5}
					strokeLinecap="round"
					strokeLinejoin="round"
					aria-hidden="true"
				/>
			)}
		</span>
	);
}
