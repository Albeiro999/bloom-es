import { useEffect, useRef } from "react";

const SIZE = 32;

/**
 * The cover as a blur of colors. It is blurred once, on 32 px, and the GPU
 * stretches the result: a CSS blur would be worked out again on every frame.
 */
export function AmbientArt({ src }: { src: string }) {
	const canvas = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		const image = new Image();
		image.onload = () => {
			const context = canvas.current?.getContext("2d");
			if (!context) return;
			context.filter = "blur(3px) saturate(1.5)";
			// Past the edges, where the blur would let the background in.
			context.drawImage(image, -6, -6, SIZE + 12, SIZE + 12);
		};
		image.src = src;
		return () => {
			image.onload = null;
		};
	}, [src]);
	return <canvas ref={canvas} width={SIZE} height={SIZE} aria-hidden="true" />;
}
