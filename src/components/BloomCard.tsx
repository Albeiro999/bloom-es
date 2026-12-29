import { useMemo, type CSSProperties } from "react";
import { validateCard, type CardNode } from "../bloomCardSchema";
import { getFormatLocale, t, useTranslation } from "../i18n";
import "./BloomCard.css";

const formatNumber = (value: number) => value.toLocaleString(getFormatLocale());

function Sparkline({ values, label }: { values: number[]; label?: string }) {
	const least = Math.min(...values);
	const span = Math.max(...values) - least;
	const points = values
		.map((value, i) => {
			const x = (i / (values.length - 1)) * 100;
			// A flat series has no span to divide by: it goes through the middle.
			const y = span ? 30 - ((value - least) / span) * 28 : 16;
			return `${x},${y}`;
		})
		.join(" ");
	return (
		<div className="bloom-card-spark">
			{label && <span className="bloom-card-label">{label}</span>}
			<svg
				viewBox="0 0 100 32"
				preserveAspectRatio="none"
				role="img"
				aria-label={label ?? formatNumber(values[values.length - 1])}
			>
				<polyline points={points} vectorEffect="non-scaling-stroke" />
			</svg>
		</div>
	);
}

function Node({ node, title }: { node: CardNode; title: string }) {
	switch (node.type) {
		case "text":
			return (
				<p
					className={`bloom-card-text size-${node.size ?? "normal"}${node.muted ? " is-muted" : ""}`}
				>
					{node.text}
				</p>
			);
		case "metric":
			return (
				<div className={`bloom-card-metric tone-${node.tone ?? "normal"}`}>
					<span className="bloom-card-label">{node.label}</span>
					<span className="bloom-card-value">
						{node.value}
						{node.unit && <small>{node.unit}</small>}
					</span>
				</div>
			);
		case "bar":
			return (
				<div className={`bloom-card-bar tone-${node.tone ?? "normal"}`}>
					{node.label && <span className="bloom-card-label">{node.label}</span>}
					<div
						className="bloom-card-track"
						role="meter"
						aria-label={node.label ?? title}
						aria-valuemin={0}
						aria-valuemax={100}
						aria-valuenow={Math.round(node.value * 100)}
						aria-valuetext={node.value.toLocaleString(getFormatLocale(), { style: "percent" })}
					>
						<div style={{ transform: `scaleX(${node.value})` }} />
					</div>
				</div>
			);
		case "sparkline":
			return <Sparkline values={node.values} label={node.label} />;
		case "badge":
			return <span className={`bloom-card-badge tone-${node.tone ?? "normal"}`}>{node.text}</span>;
		case "list":
			return (
				<ul className={`bloom-card-list is-${node.direction ?? "column"}`}>
					{node.items.map((item, i) => (
						<li key={i}>
							<Node node={item} title={title} />
						</li>
					))}
				</ul>
			);
	}
}

export function BloomCard({ spec, titled = true }: { spec: unknown; titled?: boolean }) {
	useTranslation();
	// Checked here too: whoever draws a card never has to trust where it came from.
	const result = useMemo(() => validateCard(spec), [spec]);
	if (!result.ok)
		return (
			<p className="bloom-card-broken" role="status">
				{t("platform6b.card.broken")}
			</p>
		);
	const { title, accent, body } = result.card;
	return (
		<section
			className="bloom-card"
			aria-label={titled ? undefined : title}
			style={accent ? ({ "--card-accent": accent } as CSSProperties) : undefined}
		>
			{titled && <h3 className="bloom-card-title">{title}</h3>}
			{body.map((node, i) => (
				<Node key={i} node={node} title={title} />
			))}
		</section>
	);
}
