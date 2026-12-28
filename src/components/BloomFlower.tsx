import type { CSSProperties } from "react";
import { BloomFace } from "./BloomFace";
import "./BloomFlower.css";

/** Dusk colours, from the top petal and around. */
export const PETALS = [
	"#5b7cff",
	"#7d6bff",
	"#a45cf0",
	"#c850c0",
	"#e8557f",
	"#ff7a62",
	"#ff9a52",
	"#ff7a62",
	"#e8557f",
	"#c850c0",
	"#a45cf0",
	"#7d6bff"
];

/** Bloom's flower opening up: the petals unfold around its face. Sized by CSS. */
export function BloomFlower() {
	return (
		<div className="bloom-flower" aria-hidden="true">
			<svg viewBox="-100 -100 200 200">
				<defs>
					<radialGradient id="bloom-flower-shade">
						<stop offset="0.45" stopColor="#1a1036" stopOpacity="0.55" />
						<stop offset="1" stopColor="#1a1036" stopOpacity="0" />
					</radialGradient>
				</defs>
				{PETALS.map((color, i) => (
					<path
						key={i}
						fill={color}
						style={{ "--i": i, "--turn": `${i * 30}deg` } as CSSProperties}
						d="M0 0C-36-30-29-98 0-98S36-30 0 0z"
					/>
				))}
				<circle r="78" fill="url(#bloom-flower-shade)" />
			</svg>
			<BloomFace />
		</div>
	);
}
