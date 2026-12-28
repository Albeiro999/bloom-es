import type { BloomApp } from "../types";

export const ai: BloomApp[] = [
	{
		id: "claude",
		names: ["claude"],
		petals: "sun",
		colors: ["#e59a78", "#c4593a"],
		symbol: (
			<>
				<path
					d="M12.00 9.80L12.00 2.80M13.13 10.11L15.91 5.49M13.91 10.90L19.97 7.40M14.20 12.08L19.60 12.27M13.89 13.13L19.89 16.74M13.13 13.89L15.91 18.51M12.00 14.20L12.00 21.20M10.83 13.87L7.97 18.45M10.08 13.07L3.95 16.46M9.80 12.00L4.40 12.00M10.13 10.83L4.20 7.12M10.93 10.08L8.32 5.35"
					fill="none"
					stroke="var(--a)"
					strokeWidth={1.9}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "chatgpt",
		names: ["chatgpt", "chat gpt"],
		petals: "six",
		colors: ["#86b3a6", "#17433b"],
		symbol: (
			<>
				<g fill="none" stroke="var(--a)" strokeWidth={1.85} strokeLinejoin="round">
					{[0, 60, 120, 180, 240, 300].map((turn) => (
						<path
							key={turn}
							d="M8.55 6.02A3.6 3.6 0 0 1 15.52 7.81L14.18 13.98"
							transform={`rotate(${turn} 12 12)`}
						/>
					))}
				</g>
			</>
		)
	},
	{
		id: "gemini",
		names: ["gemini"],
		petals: "eight",
		colors: ["#8ab4f8", "#4285f4", "#a86bf0"],
		symbol: (
			<>
				<path
					d="M11.2 4.1C12.33 9.32 14.68 11.67 19.9 12.8C14.68 13.93 12.33 16.28 11.2 21.5C10.07 16.28 7.72 13.93 2.5 12.8C7.72 11.67 10.07 9.32 11.2 4.1Z"
					fill="var(--a)"
				/>
				<path
					d="M18.8 2.5C19.34 4.23 19.77 4.66 21.5 5.2C19.77 5.74 19.34 6.17 18.8 7.9C18.26 6.17 17.83 5.74 16.1 5.2C17.83 4.66 18.26 4.23 18.8 2.5Z"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "copilot",
		names: ["microsoft copilot", "copilot cli", "copilot"],
		exe: ["copilot"],
		petals: "seven",
		colors: ["#8fe0f5", "#2f7df0", "#7a4fe0"],
		symbol: (
			<>
				<path
					d="M9.2 4.2H15.2C13.4 4.6 12.8 5.8 12.3 7.6L9.7 16.4C9.1 18.6 8 19.8 6.4 19.8C3.4 19.8 2.6 17.2 3.4 14.4L5.2 8C5.9 5.6 7.2 4.2 9.2 4.2Z"
					fill="var(--a)"
				/>
				<path
					d="M14.8 19.8H8.8C10.6 19.4 11.2 18.2 11.7 16.4L14.3 7.6C14.9 5.4 16 4.2 17.6 4.2C20.6 4.2 21.4 6.8 20.6 9.6L18.8 16C18.1 18.4 16.8 19.8 14.8 19.8Z"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "codex",
		names: ["codex", "openai codex"],
		petals: "clover",
		colors: ["#9aa6bd", "#2b3446"],
		symbol: (
			<>
				<path
					d="M5 6L11 11.9L5 17.8"
					fill="none"
					stroke="var(--a)"
					strokeWidth={3}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M13.8 17.8H19.2"
					fill="none"
					stroke="var(--b)"
					strokeWidth={3}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "perplexity",
		names: ["perplexity"],
		petals: "daisy",
		colors: ["#5ed6cf", "#1f8a86"],
		symbol: (
			<>
				<path
					d="M12 4V20M5.4 8L18.6 16M5.4 16L18.6 8"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2}
					strokeLinecap="round"
				/>
				<circle cx="12" cy="12" r="2" fill="var(--b)" />
			</>
		)
	},
	{
		id: "grok",
		names: ["grok"],
		petals: "five",
		colors: ["#a6a29c", "#2c2a28"],
		symbol: (
			<>
				<path
					d="M4.12 15.68C4.02 15.42 3.7 14.66 3.57 14.14C3.43 13.61 3.35 13.06 3.32 12.52C3.28 11.98 3.3 11.42 3.37 10.89C3.44 10.35 3.56 9.81 3.73 9.29C3.9 8.78 4.12 8.27 4.39 7.79C4.65 7.32 4.96 6.86 5.31 6.44C5.65 6.02 6.05 5.63 6.47 5.29C6.88 4.94 7.34 4.63 7.82 4.37C8.3 4.11 8.81 3.89 9.32 3.72C9.84 3.56 10.38 3.43 10.92 3.37C11.46 3.3 12.01 3.28 12.55 3.32C13.09 3.35 13.64 3.44 14.17 3.57C14.69 3.71 15.22 3.9 15.71 4.13C16.2 4.36 16.88 4.82 17.11 4.96L16.53 5.77C16.3 5.69 15.61 5.41 15.16 5.3C14.7 5.19 14.23 5.13 13.77 5.11C13.32 5.08 12.87 5.11 12.43 5.18C12 5.24 11.58 5.35 11.18 5.48C10.79 5.62 10.41 5.8 10.06 6C9.71 6.21 9.39 6.44 9.1 6.7C8.8 6.95 8.54 7.23 8.31 7.52C8.08 7.82 7.88 8.13 7.72 8.45C7.56 8.76 7.43 9.09 7.33 9.42C7.23 9.74 7.16 10.08 7.13 10.4C7.09 10.73 7.09 11.05 7.11 11.37C7.13 11.68 7.18 11.99 7.25 12.28C7.32 12.58 7.43 12.86 7.54 13.13C7.65 13.4 7.86 13.77 7.92 13.9A2.1 2.1 0 0 1 4.12 15.68Z"
					fill="var(--a)"
				/>
				<path
					d="M4.12 15.68C4.02 15.42 3.7 14.66 3.57 14.14C3.43 13.61 3.35 13.06 3.32 12.52C3.28 11.98 3.3 11.42 3.37 10.89C3.44 10.35 3.56 9.81 3.73 9.29C3.9 8.78 4.12 8.27 4.39 7.79C4.65 7.32 4.96 6.86 5.31 6.44C5.65 6.02 6.05 5.63 6.47 5.29C6.88 4.94 7.34 4.63 7.82 4.37C8.3 4.11 8.81 3.89 9.32 3.72C9.84 3.56 10.38 3.43 10.92 3.37C11.46 3.3 12.01 3.28 12.55 3.32C13.09 3.35 13.64 3.44 14.17 3.57C14.69 3.71 15.22 3.9 15.71 4.13C16.2 4.36 16.88 4.82 17.11 4.96L16.53 5.77C16.3 5.69 15.61 5.41 15.16 5.3C14.7 5.19 14.23 5.13 13.77 5.11C13.32 5.08 12.87 5.11 12.43 5.18C12 5.24 11.58 5.35 11.18 5.48C10.79 5.62 10.41 5.8 10.06 6C9.71 6.21 9.39 6.44 9.1 6.7C8.8 6.95 8.54 7.23 8.31 7.52C8.08 7.82 7.88 8.13 7.72 8.45C7.56 8.76 7.43 9.09 7.33 9.42C7.23 9.74 7.16 10.08 7.13 10.4C7.09 10.73 7.09 11.05 7.11 11.37C7.13 11.68 7.18 11.99 7.25 12.28C7.32 12.58 7.43 12.86 7.54 13.13C7.65 13.4 7.86 13.77 7.92 13.9A2.1 2.1 0 0 1 4.12 15.68Z"
					fill="var(--a)"
					transform="rotate(180 12 12)"
				/>
				<path
					d="M2.95 21.05C6.98 14.22 14.22 6.98 21.05 2.95C17.02 9.78 9.78 17.02 2.95 21.05Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "deepseek",
		names: ["deepseek", "deep seek"],
		petals: "seven",
		colors: ["#7f98ff", "#4d6bfe"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					fill="var(--a)"
					d="M2.6 13.4C2.6 9.4 5.5 6.8 9.2 6.8C12.7 6.8 14.4 9.2 16 10C17.5 10.8 18.6 9.7 18.3 7.8C16.4 7.7 14.8 6.4 14.4 4.1C16.6 3.9 18.3 4.8 19 6.2C19.4 4.7 20.3 3.6 21.5 3C21.7 5.2 21.3 7.2 20.3 8.2C21.4 13.2 17.7 19.9 10.7 19.9C5.6 19.9 2.6 17.5 2.6 13.4ZM5.6 12a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0 -2.4 0Z"
				/>
				<path
					fill="var(--b)"
					d="M19.26 14.78C17.71 17.65 14.76 19.9 10.7 19.9C7.13 19.9 4.59 18.72 3.39 16.61C7.6 17.6 13.4 17.4 19.26 14.78Z"
				/>
			</>
		)
	},
	{
		id: "mistral",
		names: ["mistral", "le chat", "mistral le chat"],
		petals: "eight",
		colors: ["#ffd27a", "#ff7a1a"],
		ink: "#4a1d00",
		symbol: (
			<path
				d="M3 4.8h3.6v3.6h-3.6ZM17.4 4.8h3.6v3.6h-3.6ZM3 8.4h3.6v3.6h-3.6ZM6.6 8.4h3.6v3.6h-3.6ZM13.8 8.4h3.6v3.6h-3.6ZM17.4 8.4h3.6v3.6h-3.6ZM3 12h3.6v3.6h-3.6ZM6.6 12h3.6v3.6h-3.6ZM10.2 12h3.6v3.6h-3.6ZM13.8 12h3.6v3.6h-3.6ZM17.4 12h3.6v3.6h-3.6ZM3 15.6h3.6v3.6h-3.6ZM10.2 15.6h3.6v3.6h-3.6ZM17.4 15.6h3.6v3.6h-3.6Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "ollama",
		names: ["ollama"],
		petals: "six",
		colors: ["#9aa0ab", "#2b2e35"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					fill="var(--a)"
					d="M12 5.9C12.9 5 13.8 5.5 14 6.5C13.7 4.9 14 3.4 14.9 2.5C17 3 18 5.6 17.1 8.3C18.1 9.9 18 12.4 16.8 14C16 15.1 15.6 15.8 15.6 16.6C15.7 18.2 17 18.8 17.9 19.7C18.6 20.5 18.2 21.5 17.2 21.5L12 21.5L6.8 21.5C5.8 21.5 5.4 20.5 6.1 19.7C7 18.8 8.3 18.2 8.4 16.6C8.4 15.8 8 15.1 7.2 14C6 12.4 5.9 9.9 6.9 8.3C6 5.6 7 3 9.1 2.5C10 3.4 10.3 4.9 10 6.5C10.2 5.5 11.1 5 12 5.9ZM8.28 10.6a1.02 1.17 0 1 0 2.04 0a1.02 1.17 0 1 0 -2.04 0ZM13.68 10.6a1.02 1.17 0 1 0 2.04 0a1.02 1.17 0 1 0 -2.04 0ZM9.35 13.9a2.65 2.05 0 1 0 5.3 0a2.65 2.05 0 1 0 -5.3 0Z"
				/>
				<path
					fillRule="evenodd"
					fill="var(--b)"
					d="M9.25 13.9a2.75 2.15 0 1 0 5.5 0a2.75 2.15 0 1 0 -5.5 0ZM10.32 13.6a0.68 0.68 0 1 0 1.36 0a0.68 0.68 0 1 0 -1.36 0ZM12.32 13.6a0.68 0.68 0 1 0 1.36 0a0.68 0.68 0 1 0 -1.36 0Z"
				/>
			</>
		)
	},
	{
		id: "lm-studio",
		names: ["lm studio"],
		petals: "seven",
		colors: ["#b9a5ff", "#5a3fe0"],
		symbol: (
			<>
				<rect x="3.6" y="3.9" width="11.5" height="2.9" rx="1.45" fill="var(--a)" />
				<rect x="7.4" y="8.35" width="13" height="2.9" rx="1.45" fill="var(--a)" />
				<rect x="3.6" y="12.8" width="9.5" height="2.9" rx="1.45" fill="var(--b)" />
				<rect x="15" y="12.8" width="4" height="2.9" rx="1.45" fill="var(--a)" />
				<rect x="6" y="17.25" width="12.5" height="2.9" rx="1.45" fill="var(--a)" />
			</>
		)
	},
	{
		id: "midjourney",
		names: ["midjourney", "mid journey"],
		petals: "clover",
		colors: ["#a4a9c2", "#2f3350"],
		symbol: (
			<>
				<path d="M11.5 3V17.5H4.5Z" fill="var(--a)" />
				<path d="M13.5 7V17.5H20Z" fill="var(--b)" />
				<path d="M3 19.5H21L18.6 21.5H5.4Z" fill="var(--a)" />
			</>
		)
	},
	{
		id: "hermes",
		names: ["hermes agent", "=hermes"],
		petals: "eight",
		colors: ["#d6bd8c", "#55401f"],
		symbol: (
			<>
				<path
					d="M15.7 8.3C15.9 5.4 17.8 3.2 21.1 2.6C21.7 5 21.2 6.9 19.8 8.2C20.4 8.4 21 8.3 21.5 8.1C21.4 10.3 20.4 11.7 18.9 12.3C19.4 12.6 19.9 12.6 20.4 12.5C19.8 14.1 18.7 14.8 17.8 14.9C17.9 12.2 17.3 10 15.7 8.3ZM8.3 8.3C8.1 5.4 6.2 3.2 2.9 2.6C2.3 5 2.8 6.9 4.2 8.2C3.6 8.4 3 8.3 2.5 8.1C2.6 10.3 3.6 11.7 5.1 12.3C4.6 12.6 4.1 12.6 3.6 12.5C4.2 14.1 5.3 14.8 6.2 14.9C6.1 12.2 6.7 10 8.3 8.3ZM7.5 15C7.5 10.8 9.2 8.4 12 8.4C14.8 8.4 16.5 10.8 16.5 15Z"
					fill="var(--a)"
				/>
				<path d="M7.5 15H16.5V18H7.5Z" fill="var(--b)" />
				<path
					d="M4.6 19.2C9.4 17.7 14.6 17.7 19.4 19.2"
					fill="none"
					stroke="var(--a)"
					strokeWidth={3.2}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "notebooklm",
		names: ["notebooklm", "notebook lm"],
		petals: "clover",
		colors: ["#cdb8ff", "#8a64e8"],
		symbol: (
			<>
				<rect
					x="6"
					y="4"
					width="12"
					height="16"
					rx="2"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2}
				/>
				<path
					d="M9 2.5V5.5M12 2.5V5.5M15 2.5V5.5"
					stroke="var(--a)"
					strokeWidth={1.8}
					strokeLinecap="round"
				/>
				<path d="M9 10H15M9 13.5H13.5" stroke="var(--b)" strokeWidth={1.8} strokeLinecap="round" />
			</>
		)
	},
	{
		id: "huggingface",
		names: ["hugging face", "huggingface"],
		petals: "six",
		colors: ["#ffe27a", "#ffb020"],
		ink: "#5a3200",
		symbol: (
			<>
				<path
					d="M5.9 7.9C6.5 6.1 8.9 6.1 9.5 7.9M14.5 7.9C15.1 6.1 17.5 6.1 18.1 7.9"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M8.2 10.2H15.8C15.8 12.9 14.4 14.5 12 14.5C9.6 14.5 8.2 12.9 8.2 10.2Z"
					fill="var(--a)"
					stroke="var(--a)"
					strokeWidth={0.8}
					strokeLinejoin="round"
				/>
				<path
					d="M4 17.6L3.5 15M5.9 17V13.8M7.8 17.4L8.1 15.6M20 17.6L20.5 15M18.1 17V13.8M16.2 17.4L15.9 15.6"
					fill="none"
					stroke="var(--b)"
					strokeWidth={1.8}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M3.05 17.2C3.3 20.2 4.3 21.4 5.9 21.4C7.5 21.4 8.5 20.2 8.75 17.2C7.7 16.2 4.1 16.2 3.05 17.2ZM20.95 17.2C20.7 20.2 19.7 21.4 18.1 21.4C16.5 21.4 15.5 20.2 15.25 17.2C16.3 16.2 19.9 16.2 20.95 17.2Z"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "opencode",
		names: ["opencode", "open code"],
		petals: "clover",
		colors: ["#7d8fa6", "#222a36"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					fill="var(--a)"
					d="M7.4 3.2H16.6A1.6 1.6 0 0 1 18.2 4.8V19.2A1.6 1.6 0 0 1 16.6 20.8H7.4A1.6 1.6 0 0 1 5.8 19.2V4.8A1.6 1.6 0 0 1 7.4 3.2ZM9.2 6.6V17.4H14.8V6.6Z"
				/>
				<path d="M9.2 10.8H14.8V17.4H9.2Z" fill="var(--b)" />
			</>
		)
	},
	{
		id: "poe",
		names: ["=poe", "poe ai"],
		petals: "eight",
		colors: ["#ff9ecb", "#d6457f"],
		symbol: (
			<path
				fillRule="evenodd"
				fill="var(--a)"
				d="M6.8 4H17.2A4.3 4.3 0 0 1 21.5 8.3V13.2A4.3 4.3 0 0 1 17.2 17.5H12.2L8.3 20.8C7.8 21.2 7 20.9 7 20.2V17.5H6.8A4.3 4.3 0 0 1 2.5 13.2V8.3A4.3 4.3 0 0 1 6.8 4ZM6.6 10.7A1.4 1.4 0 1 0 9.4 10.7A1.4 1.4 0 1 0 6.6 10.7ZM10.6 10.7A1.4 1.4 0 1 0 13.4 10.7A1.4 1.4 0 1 0 10.6 10.7ZM14.6 10.7A1.4 1.4 0 1 0 17.4 10.7A1.4 1.4 0 1 0 14.6 10.7Z"
			/>
		)
	},
	{
		id: "character-ai",
		names: ["character ai", "character.ai"],
		petals: "daisy",
		colors: ["#9be7ff", "#2a9fd6"],
		symbol: (
			<>
				<path
					d="M14.9 7.3A6.4 6.4 0 1 0 14.9 16.7"
					fill="none"
					stroke="var(--a)"
					strokeWidth={3.3}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<circle cx="19.4" cy="17.2" r="2" fill="var(--b)" />
			</>
		)
	},
	{
		id: "comfyui",
		names: ["comfyui", "comfy ui"],
		petals: "clover",
		colors: ["#8fa2ff", "#2a35b8"],
		symbol: (
			<>
				<path
					d="M8.6 6.4C13.6 6.4 10.6 12 15.4 12M8.6 17.6C13.6 17.6 10.6 12 15.4 12"
					fill="none"
					stroke="var(--b)"
					strokeWidth={2.1}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<rect x="2.8" y="3.4" width="7" height="6" rx="2" fill="var(--a)" />
				<rect x="2.8" y="14.6" width="7" height="6" rx="2" fill="var(--a)" />
				<rect x="14.2" y="8.4" width="7" height="7.2" rx="2.2" fill="var(--a)" />
			</>
		)
	},
	{
		id: "jan",
		names: ["=jan"],
		petals: "seven",
		colors: ["#a7d8ff", "#3c8fdd"],
		symbol: (
			<>
				<g transform="translate(12 12.7) rotate(-15) scale(.94) translate(-11.7 -13)">
					<path
						d="M8.4 12.6L6 6.8M11.4 12L10.4 4.3M14.4 12.2L15 4.6M17 13L19.4 7.6"
						fill="none"
						stroke="var(--a)"
						strokeWidth={2.6}
						strokeLinecap="round"
						strokeLinejoin="round"
					/>
					<path
						d="M7.1 11.4C7.6 13.6 7.2 14.4 6.4 13.7L5.6 13C4.8 12.2 3.6 12.3 3.1 13.1C2.6 13.9 2.8 14.8 3.5 15.7L5.8 18.7C7.4 20.8 9.7 21.6 12.3 21.4C15.8 21.1 17.7 18.6 18 14.6L18.4 12.6L15.6 11.2L12.6 10.8L9.6 11.2Z"
						fill="var(--a)"
					/>
				</g>
				<path
					d="M18.4 3.4C19.7 4.2 20.4 5.2 20.6 6.6"
					fill="none"
					stroke="var(--b)"
					strokeWidth={1.8}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M3.4 17.8C3.9 19 4.8 20 6 20.6"
					fill="none"
					stroke="var(--b)"
					strokeWidth={1.8}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "manus",
		names: ["manus"],
		petals: "six",
		colors: ["#b3a89e", "#38302c"],
		symbol: (
			<>
				<path
					d="M9.6 13L7.7 6.4M13.4 13V4.4M17.2 13L19 6.9"
					fill="none"
					stroke="var(--a)"
					strokeWidth={3.5}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M7.6 12C8 14 7.4 14.5 6.6 13.7L5.7 12.7C4.8 11.7 3.4 11.8 2.9 12.7C2.4 13.6 2.6 14.6 3.3 15.6L5.4 18.6C6.9 20.7 9.5 21.5 12.4 21.5C16.6 21.5 18.7 18.8 19 14.4L19.2 12Z"
					fill="var(--a)"
				/>
			</>
		)
	}
];
