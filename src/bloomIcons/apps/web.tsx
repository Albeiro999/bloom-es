import type { BloomApp } from "../types";

export const web: BloomApp[] = [
	{
		id: "chrome",
		names: ["chrome", "google chrome"],
		sectors: true,
		petals: "ten",
		colors: ["#ea4335", "#fbbc04", "#34a853"],
		symbol: (
			<>
				{/* `--a` is white only on the colored petals. In the other finishes the
				    petals are plain, so the ring wears the three colors instead. */}
				{["0.64 0.21 28", "0.83 0.17 84", "0.64 0.16 149"].map((color, i) => (
					<path
						key={color}
						d="M12 7.1H19.79A9.2 9.2 0 0 0 3.86 7.71L7.76 14.45A4.9 4.9 0 0 1 12 7.1Z"
						transform={`rotate(${120 * i} 12 12)`}
						fill={`oklch(from var(--a) ${color} / calc((0.97 - l) * 99))`}
					/>
				))}
				<circle
					cx="12"
					cy="12"
					r="6.1"
					fill="none"
					stroke="oklch(from var(--a) l c h / calc((l - 0.97) * 99))"
					strokeWidth={2}
				/>
				<circle cx="12" cy="12" r="3.5" fill="#4b8bf5" />
			</>
		)
	},
	{
		id: "brave",
		names: ["=brave", "brave browser"],
		petals: "five",
		colors: ["#ff8a4c", "#f0341f"],
		symbol: (
			<>
				<path
					d="M12 2.9L15.4 2.9L17.4 4.9L19.3 4.7L20.9 7.1L20 9.3C20.4 12.1 19.7 14.9 18.1 17.2C16.7 19 13.9 20.6 12 21.5C10.1 20.6 7.3 19 5.9 17.2C4.3 14.9 3.6 12.1 4 9.3L3.1 7.1L4.7 4.7L6.6 4.9L8.6 2.9L12 2.9Z"
					fill="var(--b)"
				/>
				<path
					fillRule="evenodd"
					d="M12 5.4C14.6 5.4 16.9 6.1 18.4 7.7C18.6 9.8 18.3 11.6 17.1 13.2C16.1 14.5 15.7 15.6 14.7 16.8C14 17.8 13.1 18.6 12 19.2C10.9 18.6 10 17.8 9.3 16.8C8.3 15.6 7.9 14.5 6.9 13.2C5.7 11.6 5.4 9.8 5.6 7.7C7.1 6.1 9.4 5.4 12 5.4ZM7.6 8.4L11.1 9.6L10.4 12.9L12 14.2L13.6 12.9L12.9 9.6L16.4 8.4L16.2 10.5C15.1 11.5 14.6 12.6 14.6 13.8C14.1 15 13 15.6 12 16.5C11 15.6 9.9 15 9.4 13.8C9.4 12.6 8.9 11.5 7.8 10.5Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "edge",
		names: ["microsoft edge", "=edge"],
		exe: ["msedge"],
		petals: "six",
		colors: ["#4fd1c5", "#0a6ed1", "#1b3f9a"],
		symbol: (
			<>
				<path
					d="M2.9 11.2C3.6 6.2 7.4 2.8 12.2 2.8C17.6 2.8 21.3 6.8 21.3 11.2C21.3 14.4 19.2 16.2 16.6 16.2C14.8 16.2 13.4 15.5 13.4 14.4C13.4 13.6 14.4 13.2 14.4 11.6C14.4 9.2 12.2 7.6 9.4 7.6C6.6 7.6 4.3 9 2.9 11.2Z"
					fill="var(--a)"
				/>
				<path
					d="M2.8 13.6C3.4 11 5.8 9.2 8.6 9.2C9.6 9.2 10.4 9.4 11 9.8C9.4 10.8 8.6 12.4 8.7 14.4C8.9 17.4 11.6 19.2 14.8 19.1C17 19 18.8 18.3 20.3 17.3C18.5 20 15.4 21.4 12.2 21.4C6.8 21.4 2.8 17.8 2.8 13.6Z"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "firefox",
		names: ["firefox", "mozilla firefox"],
		petals: "six",
		colors: ["#ffb347", "#ff5a1f", "#b2237e"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M6.5 12.6a5.9 5.9 0 1 0 11.8 0a5.9 5.9 0 1 0 -11.8 0ZM8.75 10.4a0.95 0.95 0 1 0 1.9 0a0.95 0.95 0 1 0 -1.9 0Z"
					fill="var(--b)"
				/>
				<path
					fillRule="evenodd"
					d="M2.6 13C2.4 10 2.8 7.2 3.8 4.4C5 5.1 5.9 6 6.4 7.1C6.7 5.8 7.3 4.6 8.2 3.6C9.3 4.8 9.9 6.2 10.1 7.8C11.6 8.4 13.4 9.2 14.8 10.4C14.2 11.7 12.8 12.1 11.4 12.3C11.1 13 10.5 13.4 9.8 13.7C9.9 14.8 10.6 15.7 11.6 16.1C13.5 16.9 15.9 16 16.6 13.8C17.6 10.7 13.5 8.4 13.6 2.5C16.6 3 18.7 5.3 19.2 8.4C19.8 7.8 20.2 7 20.3 6C21.5 8.4 21.9 11.3 21.1 14.3C20 18.5 16.4 21.5 12 21.5C6.8 21.5 2.6 17.8 2.6 13ZM8.75 10.4a0.95 0.95 0 1 0 1.9 0a0.95 0.95 0 1 0 -1.9 0Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "opera",
		names: ["opera"],
		petals: "seven",
		colors: ["#ff6b7f", "#e0182d"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M2.7 12a9.3 9.3 0 1 0 18.6 0a9.3 9.3 0 1 0 -18.6 0ZM8.2 12a3.8 6.3 0 1 0 7.6 0a3.8 6.3 0 1 0 -7.6 0Z"
					fill="var(--a)"
				/>
				<path
					d="M13.6 2.85A9.3 9.3 0 0 1 13.6 21.15C16.8 19.3 18.5 16 18.5 12C18.5 8 16.8 4.7 13.6 2.85Z"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "opera-gx",
		names: ["opera gx"],
		petals: "eight",
		colors: ["#ff4d6a", "#8d1430", "#3b0a18", "#17050a"],
		symbol: (
			<path
				d="M15.31 3.36A0.4 0.4 0 0 0 15.01 2.7L8.76 2.7A0.4 0.4 0 0 0 8.48 2.81L3.12 7.98A0.4 0.4 0 0 0 3 8.27L3 16.03A0.4 0.4 0 0 0 3.12 16.32L4.9 18.1A0.4 0.4 0 0 0 5.48 18.08L8.6 14.51A0.4 0.4 0 0 0 8.7 14.25L8.7 9.83A0.4 0.4 0 0 1 8.77 9.6L10.48 7.17A0.4 0.4 0 0 1 10.81 7L11.92 7A0.4 0.4 0 0 0 12.22 6.86ZM8.69 20.64A0.4 0.4 0 0 0 8.99 21.3L15.24 21.3A0.4 0.4 0 0 0 15.52 21.19L20.88 16.02A0.4 0.4 0 0 0 21 15.73L21 7.97A0.4 0.4 0 0 0 20.88 7.68L19.1 5.9A0.4 0.4 0 0 0 18.52 5.92L15.4 9.49A0.4 0.4 0 0 0 15.3 9.75L15.3 14.17A0.4 0.4 0 0 1 15.23 14.4L13.52 16.83A0.4 0.4 0 0 1 13.19 17L12.08 17A0.4 0.4 0 0 0 11.78 17.14Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "vivaldi",
		names: ["vivaldi"],
		petals: "seven",
		colors: ["#ff7a80", "#ef3939"],
		symbol: (
			<>
				<path
					d="M3.7 7.9C2.9 6.1 3.9 4.2 5.7 3.9C7.1 3.6 8.3 4.3 8.9 5.7L12.7 14.1L14.3 10.7C14.9 9.5 16.1 9.1 17.3 9.7C18.5 10.3 18.9 11.5 18.3 12.7L14.9 19.5C13.7 21.9 10.9 21.9 9.8 19.5Z"
					fill="var(--a)"
				/>
				<circle cx="18.4" cy="6.1" r="2.7" fill="var(--a)" />
			</>
		)
	},
	{
		id: "arc",
		names: ["=arc", "arc browser"],
		petals: "six",
		colors: ["#7cc4ff", "#3b7bff", "#c77bff"],
		symbol: (
			<>
				<path
					d="M5.4 19.4C6 11 8.4 4.5 12 4.5C15.6 4.5 18 11 18.6 19.4"
					fill="none"
					stroke="var(--a)"
					strokeWidth={3.5}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M4 12.4C7.2 16.8 14.8 17.8 20 11.6"
					fill="none"
					stroke="var(--b)"
					strokeWidth={2.8}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "zen",
		names: ["=zen", "zen browser"],
		petals: "seven",
		colors: ["#a7a3b8", "#33303f"],
		symbol: (
			<>
				<path
					d="M19.12 6.02C18.26 5.5 15.79 3.29 13.91 2.9C12.04 2.51 9.6 2.81 7.89 3.66C6.17 4.51 4.44 6.25 3.61 7.98C2.79 9.7 2.51 12.14 2.92 14.01C3.33 15.88 4.62 17.97 6.1 19.19C7.58 20.4 9.88 21.26 11.8 21.3C13.71 21.34 16.05 20.59 17.58 19.44C19.11 18.29 20.42 15.25 20.98 14.41A0.65 0.65 0 0 0 19.73 14.07C19.21 14.76 17.97 17.29 16.65 18.2C15.34 19.1 13.38 19.6 11.84 19.5C10.29 19.4 8.51 18.6 7.4 17.6C6.29 16.61 5.41 14.94 5.17 13.52C4.92 12.09 5.25 10.3 5.91 9.08C6.57 7.86 7.9 6.7 9.13 6.17C10.35 5.64 12.04 5.55 13.29 5.88C14.53 6.21 16.04 7.77 16.6 8.14A1.65 1.65 0 0 0 19.12 6.02Z"
					fill="var(--a)"
				/>
				<path
					d="M9.4 9.2H14.6L9.4 14.8H14.6"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.3}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "tor-browser",
		names: ["tor browser", "=tor"],
		petals: "eight",
		colors: ["#b99bff", "#6a3fd1"],
		symbol: (
			<>
				<path
					d="M12 7C11.4 8.8 9.4 9.6 7.4 10.8C4.8 12.4 3.2 14 3.2 16C3.2 19.4 7 21.5 12 21.5C17 21.5 20.8 19.4 20.8 16C20.8 14 19.2 12.4 16.6 10.8C14.6 9.6 12.6 8.8 12 7Z"
					fill="var(--a)"
				/>
				<path
					d="M12 10.6C11.2 12.2 6.4 13.2 6.4 16.2C6.4 18.4 8.8 19.9 12 19.9C15.2 19.9 17.6 18.4 17.6 16.2C17.6 13.2 12.8 12.2 12 10.6Z"
					fill="var(--b)"
				/>
				<path
					d="M12 13.4C11.5 14.3 9.4 14.9 9.4 16.6C9.4 17.8 10.5 18.6 12 18.6C13.5 18.6 14.6 17.8 14.6 16.6C14.6 14.9 12.5 14.3 12 13.4Z"
					fill="var(--a)"
				/>
				<path
					d="M12 9C11.2 6.6 9.9 5 7.9 4.2C9.9 3.6 11.3 4.2 12 5.2C12.7 4.2 14.1 3.6 16.1 4.2C14.1 5 12.8 6.6 12 9Z"
					fill="var(--a)"
				/>
				<path d="M12 6.6V3.4" stroke="var(--a)" strokeWidth={1.8} strokeLinecap="round" />
			</>
		)
	},
	{
		id: "duckduckgo",
		names: ["duckduckgo", "duck duck go"],
		petals: "ten",
		colors: ["#ffb347", "#de5833"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M8.6 3.9C8.9 2.9 10.2 2.4 11.7 2.6C11.4 3 11.4 3.3 11.5 3.6C14.8 4.2 16.8 6.6 16.8 9.6C16.8 12.6 14.8 13.6 14.4 16.2H6.6C6.4 13.8 4.1 12.6 4.1 9.4C4.1 6.8 5.9 4.7 8.6 3.9ZM9.3 8.6a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0 -2.6 0Z"
					fill="var(--a)"
				/>
				<path
					d="M15.1 7.2C16.4 8.4 18 8.7 19.7 8.4C21.4 8.1 22 9.6 21 10.5C20.4 11.1 19.6 11.5 18.6 11.7C18.5 13.1 17 14 15.4 13.7C13.6 13.3 12.9 11.8 13.1 10.2C13.3 8.8 14.1 7.6 15.1 7.2Z"
					fill="var(--b)"
				/>
				<path
					d="M10.5 18.7L6 17.2C5.2 16.9 4.6 17.3 4.6 18.1V20.5C4.6 21.3 5.2 21.7 6 21.4L10.5 19.9L15 21.4C15.8 21.7 16.4 21.3 16.4 20.5V18.1C16.4 17.3 15.8 16.9 15 17.2Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "chromium",
		names: ["chromium"],
		petals: "daisy",
		colors: ["#a9ccff", "#4f86f0", "#2a5bc4"],
		symbol: (
			<>
				<path
					d="M15.46 8.75L20.82 8.75A9.4 9.4 0 0 1 12.06 21.4L16.11 14.38A4.75 4.75 0 0 0 15.46 8.75ZM13.08 16.63L10.4 21.26A9.4 9.4 0 0 1 3.83 7.35L7.89 14.38A4.75 4.75 0 0 0 13.08 16.63ZM7.45 10.63L4.78 5.99A9.4 9.4 0 0 1 20.11 7.25L12 7.25A4.75 4.75 0 0 0 7.45 10.63Z"
					fill="var(--a)"
				/>
				<circle cx="12" cy="12" r="3" fill="var(--b)" />
			</>
		)
	},
	{
		id: "librewolf",
		names: ["librewolf", "libre wolf"],
		petals: "six",
		colors: ["#8ee0e4", "#2470c4"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M12 8.4C13.2 8.4 14.4 8 15.2 7.2C16.4 5.8 17.4 4.2 18.6 2.6C19.6 5 20.2 7.8 19.8 10.6C20.4 11.6 21 12.6 21.4 13.8C20.6 13.8 20 13.8 19.4 13.9C19.4 15 19.2 16 18.9 17C18.2 16.8 17.6 16.7 17 16.6C15.6 18.8 14 20.6 12 21.5C10 20.6 8.4 18.8 7 16.6C6.4 16.7 5.8 16.8 5.1 17C4.8 16 4.6 15 4.6 13.9C4 13.8 3.4 13.8 2.6 13.8C3 12.6 3.6 11.6 4.2 10.6C3.8 7.8 4.4 5 5.4 2.6C6.6 4.2 7.6 5.8 8.8 7.2C9.6 8 10.8 8.4 12 8.4ZM7.2 11.2L10.8 12.9C10.6 14 9.7 14.4 8.8 14C7.9 13.6 7.3 12.6 7.2 11.2ZM16.8 11.2L13.2 12.9C13.4 14 14.3 14.4 15.2 14C16.1 13.6 16.7 12.6 16.8 11.2Z"
					fill="var(--a)"
				/>
				<path
					d="M12 14.6C13 15.6 14.2 17 14.4 18.6C13.7 20 12.9 21 12 21.5C11.1 21 10.3 20 9.6 18.6C9.8 17 11 15.6 12 14.6Z"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "waterfox",
		names: ["waterfox"],
		petals: "eight",
		colors: ["#8fe0ff", "#1f7fd0"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M12 7.6C13.2 7.6 14.2 7.2 15 6.5C16.2 5 17.8 3.4 19.8 2.6C20.6 5.4 20.6 8.3 19.6 10.9C18.6 13.4 15.4 15.2 12 17.4C8.6 15.2 5.4 13.4 4.4 10.9C3.4 8.3 3.4 5.4 4.2 2.6C6.2 3.4 7.8 5 9 6.5C9.8 7.2 10.8 7.6 12 7.6ZM7.25 10.5a1.15 1.15 0 1 0 2.3 0a1.15 1.15 0 1 0 -2.3 0ZM14.45 10.5a1.15 1.15 0 1 0 2.3 0a1.15 1.15 0 1 0 -2.3 0Z"
					fill="var(--a)"
				/>
				<path
					d="M3.8 18.5C5.5 16.8 7 16.8 8.7 18.5C10.6 20.4 13.4 20.4 15.3 18.5C17 16.8 18.5 16.8 20.2 18.5"
					fill="none"
					stroke="var(--b)"
					strokeWidth={2.3}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "safari",
		names: ["safari"],
		petals: "eight",
		colors: ["#8fd9ff", "#1a7de0"],
		symbol: (
			<>
				<circle cx="12" cy="12" r="8.3" fill="none" stroke="var(--a)" strokeWidth={2.1} />
				<path
					d="M17.4 6.6L14 14L10 10Z"
					fill="var(--a)"
					stroke="var(--a)"
					strokeWidth={0.8}
					strokeLinejoin="round"
				/>
				<path
					d="M6.6 17.4L10 10L14 14Z"
					fill="var(--b)"
					stroke="var(--b)"
					strokeWidth={0.8}
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "samsung-internet",
		names: ["samsung internet", "internet samsung"],
		petals: "six",
		colors: ["#c18cff", "#6a3ae0"],
		symbol: (
			<>
				<path
					d="M5.4 13.5A6.9 6.9 0 0 1 17.4 7.6C13.8 8.4 9.4 10.4 5.4 13.5ZM18.6 10.5A6.9 6.9 0 0 1 6.6 16.4C10.2 15.6 14.6 13.6 18.6 10.5Z"
					fill="var(--a)"
				/>
				<path
					d="M7 9.6C4 12.4 2.8 15 3.7 16.3C5 18 10 16.6 14.6 13.5C19.2 10.4 21.5 7.1 20.3 5.6C19.8 4.9 18.4 4.8 16.6 5.3"
					fill="none"
					stroke="var(--b)"
					strokeWidth={1.9}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "comet",
		names: ["comet browser", "=comet"],
		petals: "eight",
		colors: ["#8ab0ff", "#3346c9"],
		symbol: (
			<>
				<circle cx="16.3" cy="7.7" r="4.7" fill="var(--a)" />
				<path
					d="M11.7 12.3L3.8 20.2"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.6}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M10 8.2L5.4 12.8M15.8 14L11.2 18.6"
					fill="none"
					stroke="var(--b)"
					strokeWidth={2.2}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "dia",
		names: ["=dia", "dia browser"],
		petals: "six",
		colors: ["#ffc2e6", "#c85ac0"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					fill="var(--a)"
					d="M5 5H11.5A7 7 0 0 1 11.5 19H5Z M9 9V15H11.2A3 3 0 0 0 11.2 9Z"
				/>
			</>
		)
	},
	{
		id: "internet-explorer",
		names: ["internet explorer", "=ie"],
		petals: "eight",
		colors: ["#4fb3ff", "#0a64c8"],
		symbol: (
			<>
				<path
					d="M18 12.3H8.2M18 12.3A6.1 6.1 0 1 0 16.6 16.2"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.9}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M15.3 5C17.6 3.8 19.7 3.4 20.3 4.5C20.7 5.4 20.3 6.8 19.3 8.4M5.6 14.7C3.7 17.3 3.1 19.4 3.8 20.1C4.5 20.9 6.6 20.2 8.9 18.8"
					fill="none"
					stroke="var(--b)"
					strokeWidth={1.8}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	}
];
