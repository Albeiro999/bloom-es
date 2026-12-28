import { useEffect, useRef } from "react";
import "./BloomFace.css";

const PETALS =
	"M50 2C51.4 2 53 3.5 54.3 4.7C55.6 5.8 56.7 8.1 57.9 9.2C59 10.3 60.1 10.9 61.4 11.2C62.6 11.6 63.9 11.7 65.4 11.4C67 11.1 69.1 9.8 70.9 9.5C72.6 9.2 74.7 8.8 76 9.6C77.2 10.4 77.7 12.5 78.2 14.2C78.6 15.9 78.3 18.4 78.7 19.9C79.1 21.5 79.7 22.5 80.5 23.5C81.4 24.5 82.4 25.3 83.9 25.9C85.3 26.5 87.8 26.5 89.5 27.2C91.1 27.9 93.1 28.7 93.7 30.1C94.3 31.4 93.6 33.4 93 35.1C92.5 36.8 90.9 38.7 90.4 40.2C89.9 41.7 89.8 42.9 90 44.3C90.2 45.6 90.6 46.7 91.5 48C92.4 49.3 94.5 50.7 95.5 52.2C96.5 53.6 97.7 55.4 97.5 56.8C97.3 58.3 95.6 59.6 94.3 60.7C92.9 61.9 90.5 62.6 89.3 63.6C88 64.6 87.3 65.6 86.7 66.8C86.2 68 85.9 69.2 86 70.8C86.1 72.4 87.1 74.6 87.1 76.4C87.2 78.2 87.2 80.3 86.3 81.4C85.3 82.5 83.2 82.8 81.4 83C79.7 83.2 77.3 82.5 75.7 82.7C74.1 82.8 72.9 83.3 71.8 84C70.7 84.7 69.9 85.6 69 86.9C68.2 88.3 67.9 90.8 66.9 92.3C66 93.8 64.9 95.6 63.5 96.1C62.1 96.5 60.2 95.5 58.6 94.7C57 94 55.4 92.1 54 91.4C52.5 90.7 51.3 90.4 50 90.4C48.7 90.4 47.5 90.7 46 91.4C44.6 92.1 43 94 41.4 94.7C39.8 95.5 37.9 96.5 36.5 96.1C35.1 95.6 34 93.8 33.1 92.3C32.1 90.8 31.8 88.3 31 86.9C30.1 85.6 29.3 84.7 28.2 84C27.1 83.3 25.9 82.8 24.3 82.7C22.7 82.5 20.3 83.2 18.6 83C16.8 82.8 14.7 82.5 13.7 81.4C12.8 80.3 12.8 78.2 12.9 76.4C12.9 74.6 13.9 72.4 14 70.8C14.1 69.2 13.8 68 13.3 66.8C12.7 65.6 12 64.6 10.7 63.6C9.5 62.6 7.1 61.9 5.7 60.7C4.4 59.6 2.7 58.3 2.5 56.8C2.3 55.4 3.5 53.6 4.5 52.2C5.5 50.7 7.6 49.3 8.5 48C9.4 46.7 9.8 45.6 10 44.3C10.2 42.9 10.1 41.7 9.6 40.2C9.1 38.7 7.5 36.8 7 35.1C6.4 33.4 5.7 31.4 6.3 30.1C6.9 28.7 8.9 27.9 10.5 27.2C12.2 26.5 14.7 26.5 16.1 25.9C17.6 25.3 18.6 24.5 19.5 23.5C20.3 22.5 20.9 21.5 21.3 19.9C21.7 18.4 21.4 15.9 21.8 14.2C22.3 12.5 22.8 10.4 24 9.6C25.3 8.8 27.4 9.2 29.1 9.5C30.9 9.8 33 11.1 34.6 11.4C36.1 11.7 37.4 11.6 38.6 11.2C39.9 10.9 41 10.3 42.1 9.2C43.3 8.1 44.4 5.8 45.7 4.7C47 3.5 48.6 2 50 2Z";

/** Bloom's own flower, awake: it blinks, and its eyes follow the pointer. Sized by CSS. */
export function BloomFace() {
	const face = useRef<SVGSVGElement>(null);
	const eyes = useRef<SVGGElement>(null);
	// By hand: an endless CSS animation would work on every frame between blinks.
	useEffect(() => {
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		const blink = () => eyes.current!.animate({ transform: ["none", "scaleY(0.08)", "none"] }, 210);
		const timer = setInterval(blink, 6000);
		return () => clearInterval(timer);
	}, []);
	useEffect(() => {
		// A mouse can report its place a thousand times a second: once a frame is enough.
		let frame = 0;
		let at = { x: 0, y: 0 };
		const draw = () => {
			frame = 0;
			const { left, top, width, height } = face.current!.getBoundingClientRect();
			const x = at.x - left - width / 2;
			const y = at.y - top - height * 0.42;
			// All the way to one side once the pointer is a flower away.
			const share = 1 / Math.max(width, Math.hypot(x, y));
			face.current!.style.setProperty("--look-x", (x * share).toFixed(2));
			face.current!.style.setProperty("--look-y", (y * share).toFixed(2));
		};
		const look = ({ clientX, clientY }: PointerEvent) => {
			at = { x: clientX, y: clientY };
			frame ||= requestAnimationFrame(draw);
		};
		window.addEventListener("pointermove", look);
		return () => {
			window.removeEventListener("pointermove", look);
			cancelAnimationFrame(frame);
		};
	}, []);
	return (
		<svg ref={face} className="bloom-face" viewBox="0 0 100 100" aria-hidden="true">
			<path className="bloom-face-petals" d={PETALS} />
			<g ref={eyes} className="bloom-face-eyes">
				<circle cx="38.5" cy="42" r="7.4" />
				<circle cx="61.5" cy="42" r="7.4" />
				<circle className="bloom-face-pupil" cx="38.5" cy="42" r="3.4" />
				<circle className="bloom-face-pupil is-right" cx="61.5" cy="42" r="3.4" />
			</g>
		</svg>
	);
}
