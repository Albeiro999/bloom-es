import type { BloomApp } from "../types";

const line = (width: number) => ({
	fill: "none",
	stroke: "var(--a)",
	strokeWidth: width,
	strokeLinecap: "round" as const,
	strokeLinejoin: "round" as const
});
const soft = (width: number) => ({ ...line(width), stroke: "var(--b)" });

export const media: BloomApp[] = [
	{
		id: "spotify",
		names: ["spotify"],
		petals: "daisy",
		colors: ["#4be37c", "#119a45"],
		symbol: (
			<>
				<path
					d="M5 8.700c4.800-1.400 10-.9 14 1.300"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.5}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M6 12.600c4-1.100 8.200-.700 11.500 1.100"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.2}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M7 16.200c3.200-.8 6.400-.500 9 .9"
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
		id: "youtube",
		names: ["youtube"],
		petals: "seven",
		colors: ["#ff7469", "#e01a20", "#7f0a0e"],
		symbol: (
			<path
				d="M12 5.4C15.6 5.4 17.8 5.5 19 5.75C20.3 6 21.1 6.8 21.3 8.1C21.5 9.4 21.5 10.6 21.5 12C21.5 13.4 21.5 14.6 21.3 15.9C21.1 17.2 20.3 18 19 18.25C17.8 18.5 15.6 18.6 12 18.6C8.4 18.6 6.2 18.5 5 18.25C3.7 18 2.9 17.2 2.7 15.9C2.5 14.6 2.5 13.4 2.5 12C2.5 10.6 2.5 9.4 2.7 8.1C2.9 6.8 3.7 6 5 5.75C6.2 5.5 8.4 5.4 12 5.4ZM9.8 9.25A.5 .5 0 0 1 10.55 8.82L15.43 11.56A.5 .5 0 0 1 15.43 12.44L10.55 15.18A.5 .5 0 0 1 9.8 14.75Z"
				fill="var(--a)"
				fillRule="evenodd"
			/>
		)
	},
	{
		id: "youtube-music",
		names: ["youtube music"],
		petals: "eight",
		colors: ["#ff7a72", "#f01d2c", "#8a0613"],
		symbol: (
			<>
				<circle cx={12} cy={12} r={8.6} {...line(1.9)} />
				<path
					d="M9.7 8.9a.7.7 0 0 1 1.07-.6l4.9 3.1a.7.7 0 0 1 0 1.2l-4.9 3.1a.7.7 0 0 1-1.07-.6Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "netflix",
		names: ["netflix"],
		petals: "five",
		colors: ["#ff6a6e", "#c8102e", "#5e0006"],
		symbol: <path d="M6.2 4h3.5l5.1 9.8V4h3v16h-3.5l-5.1-9.8V20h-3Z" fill="var(--a)" />
	},
	{
		id: "prime-video",
		names: ["prime video", "amazon prime video"],
		petals: "six",
		colors: ["#7fd6ff", "#1a7fd0", "#0a3d6e"],
		symbol: (
			<>
				<path d="M8.6 5.4 17.6 10.6 8.6 15.8Z" fill="var(--a)" />
				<path d="M5 18.2c4.5 2.2 9.5 2.2 14.2-.2" {...line(2.2)} />
			</>
		)
	},
	{
		id: "disney-plus",
		names: ["disney plus", "disney+"],
		petals: "daisy",
		colors: ["#6f8cff", "#2540d6", "#06114a"],
		symbol: (
			<>
				<path
					d="M4 9.8H8.3C12 9.8 14.4 11.9 14.4 15.1S12 20.4 8.3 20.4H4ZM7 12.4V17.8H8.2C10.2 17.8 11.3 16.8 11.3 15.1S10.2 12.4 8.2 12.4Z"
					fill="var(--a)"
					fillRule="evenodd"
				/>
				<path
					d="M17 12.6A.6 .6 0 0 1 17.6 12L18.8 12A.6 .6 0 0 1 19.4 12.6L19.4 13.9L20.7 13.9A.6 .6 0 0 1 21.3 14.5L21.3 15.7A.6 .6 0 0 1 20.7 16.3L19.4 16.3L19.4 17.6A.6 .6 0 0 1 18.8 18.2L17.6 18.2A.6 .6 0 0 1 17 17.6L17 16.3L15.7 16.3A.6 .6 0 0 1 15.1 15.7L15.1 14.5A.6 .6 0 0 1 15.7 13.9L17 13.9Z"
					fill="var(--a)"
				/>
				<path
					d="M3.4 8.6C5 5 8.6 3 12.6 3C16.8 3 20 5.2 21.2 9.6C21.3 10 20.8 10.2 20.6 9.9C18.6 6.8 15.8 5.2 12.2 5.2C9 5.2 6.4 6.5 4.7 9.1C4.1 10 3 9.5 3.4 8.6Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "max",
		names: ["hbo max", "=max"],
		petals: "six",
		colors: ["#c7a6ff", "#7a3ef0", "#2c0a6e"],
		symbol: (
			<path
				d="M4.5 17V11.2c0-1.6 1.1-2.7 2.6-2.7s2.4 1.1 2.4 2.7V17M9.5 11.2c0-1.6 1.1-2.7 2.6-2.7s2.4 1.1 2.4 2.7V17"
				{...line(2.6)}
			/>
		)
	},
	{
		id: "crunchyroll",
		names: ["crunchyroll"],
		petals: "eight",
		colors: ["#ff9a3d", "#f06a12", "#8f3300"],
		symbol: (
			<>
				<path d="M16.6 7.4A6.6 6.6 0 1 0 16.6 16.6" {...line(2.8)} />
				<path d="M10 9.2 14.4 12 10 14.8Z" fill="var(--a)" />
			</>
		)
	},
	{
		id: "twitch",
		names: ["twitch"],
		petals: "five",
		colors: ["#c8a2ff", "#9146ff", "#4b1fa0"],
		symbol: (
			<path
				fillRule="evenodd"
				fill="var(--a)"
				d="M5 4 3.8 7.4v11.5h4.6V22h2.9l2.8-3.1h3.7l4.1-4.1V4ZM9.2 8.2h1.9v5.2H9.2ZM14.4 8.2h1.9v5.2h-1.9Z"
			/>
		)
	},
	{
		id: "kick",
		names: ["=kick", "kick streaming"],
		petals: "six",
		colors: ["#a6ff7a", "#53e01f", "#1f9608"],
		ink: "#0c2b04",
		symbol: (
			<path
				d="M3.25 3.25H10.75V5.8H3.25ZM15.75 3.25H20.75V5.8H15.75ZM3.25 5.75H10.75V8.3H3.25ZM13.25 5.75H20.75V8.3H13.25ZM3.25 8.25H18.25V10.8H3.25ZM3.25 10.75H15.75V13.3H3.25ZM3.25 13.25H18.25V15.8H3.25ZM3.25 15.75H10.75V18.3H3.25ZM13.25 15.75H20.75V18.3H13.25ZM3.25 18.25H10.75V20.75H3.25ZM15.75 18.25H20.75V20.75H15.75Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "vlc",
		names: ["vlc media player", "vlc"],
		petals: "clover",
		colors: ["#ff9a2e", "#e06000", "#8f3300"],
		symbol: (
			<>
				<path
					d="M10.45 3.4C10.7 2.8 11.3 2.6 12 2.6C12.7 2.6 13.3 2.8 13.55 3.4L14.83 6.4Q12 7.42 9.17 6.4Z"
					fill="var(--a)"
				/>
				<path d="M9.17 6.4Q12 7.42 14.83 6.4L15.87 9Q12 10.39 8.13 9Z" fill="var(--b)" />
				<path d="M8.13 9Q12 10.39 15.87 9L16.95 11.7Q12 13.48 7.05 11.7Z" fill="var(--a)" />
				<path d="M7.05 11.7Q12 13.48 16.95 11.7L18.03 14.4Q12 16.57 5.97 14.4Z" fill="var(--b)" />
				<path d="M5.97 14.4Q12 16.57 18.03 14.4L18.91 16.6Q12 19.09 5.09 16.6Z" fill="var(--a)" />
				<path
					d="M5 17.5A7.4 3.4 0 0 0 19 17.5L21.1 19.9A.9 .9 0 0 1 20.4 21.4H3.6A.9 .9 0 0 1 2.9 19.9Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "mpv",
		names: ["mpv", "mpv media player"],
		petals: "seven",
		colors: ["#8d95a5", "#4a5160", "#1a1d24"],
		symbol: (
			<>
				<path d="M5 7.4 13 12 5 16.6Z" fill="var(--a)" />
				<path d="M15.4 8.8c1.2 1.5 1.2 4.9 0 6.4" {...line(2)} />
				<path d="M18.6 6.6c2 2.2 2 8.6 0 10.8" {...soft(1.9)} />
			</>
		)
	},
	{
		id: "itunes",
		names: ["itunes"],
		petals: "daisy",
		colors: ["#ff9bd9", "#d64fb4", "#5e1a52"],
		symbol: (
			<>
				<path d="M9.6 17.2V6.4l8.8-2v10.8" {...line(2.2)} />
				<ellipse cx={7.6} cy={17.4} rx={2.6} ry={2.2} fill="var(--a)" />
				<ellipse cx={16.4} cy={15.2} rx={2.6} ry={2.2} fill="var(--a)" />
			</>
		)
	},
	{
		id: "apple-music",
		names: ["apple music"],
		petals: "five",
		colors: ["#ff7d8f", "#fa2d48", "#8f0d22"],
		symbol: (
			<>
				<ellipse cx={8.8} cy={16.6} rx={3} ry={2.4} fill="var(--a)" />
				<path d="M11.6 16.6V5.4l6.6 2.2" {...line(2.2)} />
			</>
		)
	},
	{
		id: "amazon-music",
		names: ["amazon music"],
		petals: "six",
		colors: ["#8fe9ff", "#1db3d9", "#0c5d75"],
		symbol: (
			<>
				<ellipse cx={8.6} cy={16} rx={2.6} ry={2.2} fill="var(--a)" />
				<path d="M11.2 16V5c2.6.6 4.6 2 5.4 4" {...line(2.2)} />
				<path d="M6 20.4q6 2.2 12-.2" {...line(1.9)} />
			</>
		)
	},
	{
		id: "tidal",
		names: ["=tidal", "tidal music"],
		petals: "eight",
		colors: ["#8d95a5", "#2a2e37"],
		symbol: (
			<path
				d="M5.45 5.95A0.35 0.35 0 0 1 5.95 5.95L8.6 8.6A0.35 0.35 0 0 1 8.6 9.1L5.95 11.75A0.35 0.35 0 0 1 5.45 11.75L2.8 9.1A0.35 0.35 0 0 1 2.8 8.6ZM11.75 5.95A0.35 0.35 0 0 1 12.25 5.95L14.9 8.6A0.35 0.35 0 0 1 14.9 9.1L12.25 11.75A0.35 0.35 0 0 1 11.75 11.75L9.1 9.1A0.35 0.35 0 0 1 9.1 8.6ZM18.05 5.95A0.35 0.35 0 0 1 18.55 5.95L21.2 8.6A0.35 0.35 0 0 1 21.2 9.1L18.55 11.75A0.35 0.35 0 0 1 18.05 11.75L15.4 9.1A0.35 0.35 0 0 1 15.4 8.6ZM11.75 12.25A0.35 0.35 0 0 1 12.25 12.25L14.9 14.9A0.35 0.35 0 0 1 14.9 15.4L12.25 18.05A0.35 0.35 0 0 1 11.75 18.05L9.1 15.4A0.35 0.35 0 0 1 9.1 14.9Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "deezer",
		names: ["deezer"],
		petals: "seven",
		colors: ["#8fa6ff", "#4a52e0", "#20207a"],
		symbol: (
			<>
				<path d="M4.6 16.5v-5M8.4 16.5v-10M12.2 16.5v-12M16 16.5v-10M19.4 16.5v-5" {...line(2.4)} />
			</>
		)
	},
	{
		id: "soundcloud",
		names: ["soundcloud"],
		petals: "daisy",
		colors: ["#ff9a4a", "#f05a00", "#9c3300"],
		symbol: (
			<>
				<path
					d="M9.2 17.6h9.4a3.6 3.6 0 0 0 .2-7.2 4.8 4.8 0 0 0-9-1.1 3.2 3.2 0 0 0-.6 8.3Z"
					fill="var(--a)"
				/>
				<path d="M3.6 12v3M6.2 10.5v6" {...soft(1.9)} />
			</>
		)
	},
	{
		id: "plex",
		names: ["plex", "plex media server"],
		petals: "six",
		colors: ["#ffd45c", "#e5a00d", "#8a5a00"],
		ink: "#3d2600",
		symbol: <path d="M8.2 3.6 15.8 12 8.2 20.4h4.2L20 12l-7.6-8.4Z" fill="var(--a)" />
	},
	{
		id: "stremio",
		names: ["stremio"],
		petals: "eight",
		colors: ["#a477ff", "#6c3bd9", "#2c1369"],
		symbol: (
			<path
				d="M8 5.2c-.6-.4-1.4 0-1.4.8v12c0 .8.8 1.2 1.4.8l10.4-6c.6-.3.6-1.3 0-1.7Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "kodi",
		names: ["kodi"],
		petals: "five",
		colors: ["#7fe8ff", "#17b8e0", "#0a5a7a"],
		symbol: (
			<path
				d="M2.79 12.39A.55 .55 0 0 1 2.79 11.61L5.76 8.64A.55 .55 0 0 1 6.7 9.03L6.7 14.97A.55 .55 0 0 1 5.76 15.36ZM8.05 6.58A.55 .55 0 0 1 8.21 6.19L11.61 2.79A.55 .55 0 0 1 12.39 2.79L15.94 6.34A.55 .55 0 0 1 15.94 7.11L8.99 14.06A.55 .55 0 0 1 8.05 13.67ZM16.89 8.06A.55 .55 0 0 1 17.66 8.06L21.21 11.61A.55 .55 0 0 1 21.21 12.39L17.66 15.94A.55 .55 0 0 1 16.89 15.94L13.34 12.39A.55 .55 0 0 1 13.34 11.61ZM11.61 13.34A.55 .55 0 0 1 12.39 13.34L15.94 16.89A.55 .55 0 0 1 15.94 17.66L12.39 21.21A.55 .55 0 0 1 11.61 21.21L8.06 17.66A.55 .55 0 0 1 8.06 16.89Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "jellyfin",
		names: ["jellyfin"],
		petals: "daisy",
		colors: ["#7cc8ff", "#00a4dc", "#6a3fd6"],
		symbol: (
			<>
				<path d="M5 12.4a7 7 0 0 1 14 0Z" fill="var(--a)" />
				<path
					d="M8 14.4c-.8 1.6-.5 3.2-1.5 4.8M12 14.4c0 1.8-.5 3.4 0 5M16 14.4c.8 1.6.5 3.2 1.5 4.8"
					{...soft(1.9)}
				/>
			</>
		)
	},
	{
		id: "obs-studio",
		names: ["obs studio", "=obs"],
		petals: "sun",
		colors: ["#7d8796", "#2b2f38", "#14171d"],
		symbol: (
			<>
				<circle cx={12} cy={12} r={8.2} {...line(2.2)} />
				<circle cx={12} cy={12} r={4.2} fill="var(--a)" />
			</>
		)
	},
	{
		id: "streamlabs",
		names: ["streamlabs", "streamlabs obs"],
		petals: "ten",
		colors: ["#7ff3a1", "#2fc26b", "#0f6e3a"],
		symbol: (
			<>
				<path d="M4.4 19.6V13.4A9 9 0 0 1 13.4 4.4H19.6" {...line(3)} />
				<path
					d="M10.4 13.2A1.8 1.8 0 0 1 12.2 11.4L12.2 11.4A1.8 1.8 0 0 1 14 13.2L14 18.2A1.8 1.8 0 0 1 12.2 20L12.2 20A1.8 1.8 0 0 1 10.4 18.2Z"
					fill="var(--a)"
				/>
				<path
					d="M16.6 13.2A1.8 1.8 0 0 1 18.4 11.4L18.4 11.4A1.8 1.8 0 0 1 20.2 13.2L20.2 18.2A1.8 1.8 0 0 1 18.4 20L18.4 20A1.8 1.8 0 0 1 16.6 18.2Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "audacity",
		names: ["audacity"],
		petals: "clover",
		colors: ["#7ad4ff", "#2a9fe0", "#0a4d7a"],
		symbol: (
			<>
				<path d="M4.4 14V11.6A7.6 7.6 0 0 1 19.6 11.6V14" {...line(2.4)} />
				<path
					d="M2.7 14.2A1.8 1.8 0 0 1 4.5 12.4L4.9 12.4A1.8 1.8 0 0 1 6.7 14.2L6.7 18.6A1.8 1.8 0 0 1 4.9 20.4L4.5 20.4A1.8 1.8 0 0 1 2.7 18.6ZM17.3 14.2A1.8 1.8 0 0 1 19.1 12.4L19.5 12.4A1.8 1.8 0 0 1 21.3 14.2L21.3 18.6A1.8 1.8 0 0 1 19.5 20.4L19.1 20.4A1.8 1.8 0 0 1 17.3 18.6Z"
					fill="var(--a)"
				/>
				<path d="M9.4 14.6V18M12 11.6V20.4M14.6 14.6V18" {...soft(1.7)} />
			</>
		)
	},
	{
		id: "foobar2000",
		names: ["foobar2000", "foobar"],
		petals: "eight",
		colors: ["#9aa5b8", "#4a5162", "#1c202a"],
		symbol: (
			<path
				d="M12 2.8C17.2 2.8 20.4 5.8 20.4 10.2C20.4 15.6 15.8 21.4 12 21.4C8.2 21.4 3.6 15.6 3.6 10.2C3.6 5.8 6.8 2.8 12 2.8ZM13.2 15C12.8 11.6 15 9.2 18.6 9.2C18.8 12.6 16.8 15 13.2 15ZM10.8 15C11.2 11.6 9 9.2 5.4 9.2C5.2 12.6 7.2 15 10.8 15Z"
				fill="var(--a)"
				fillRule="evenodd"
			/>
		)
	},
	{
		id: "aimp",
		names: ["aimp"],
		petals: "six",
		colors: ["#ffe08a", "#ffb830", "#a35c00"],
		ink: "#3b2300",
		symbol: (
			<>
				<path d="M4.5 19.6L12 4.6L19.5 19.6" {...line(3)} />
				<path d="M8.4 15.6C9.4 13.6 10.8 13.6 12 15.2S14.6 16.8 15.6 14.8" {...line(2.1)} />
			</>
		)
	},
	{
		id: "winamp",
		names: ["winamp"],
		petals: "seven",
		colors: ["#ff9a5a", "#ff5a1f", "#8f2a00"],
		symbol: (
			<path
				d="M8.75 4.85A4.6 4.6 0 0 1 15.25 4.85L19.15 8.75A4.6 4.6 0 0 1 19.15 15.25L15.25 19.15A4.6 4.6 0 0 1 8.75 19.15L4.85 15.25A4.6 4.6 0 0 1 4.85 8.75ZM14.05 6.33A.3 .3 0 0 0 13.52 6.06L8.21 12.51A.3 .3 0 0 0 8.44 13L10.81 13A.3 .3 0 0 1 11.1 13.38L9.95 17.67A.3 .3 0 0 0 10.48 17.94L15.79 11.49A.3 .3 0 0 0 15.56 11L13.19 11A.3 .3 0 0 1 12.9 10.62Z"
				fill="var(--a)"
				fillRule="evenodd"
			/>
		)
	},
	{
		id: "musicbee",
		names: ["musicbee", "music bee"],
		petals: "daisy",
		colors: ["#ffe36b", "#ffc107", "#9a6a00"],
		ink: "#3d2a00",
		symbol: (
			<>
				<path
					d="M7.1 6.9a2.5 4.3 0 1 0 5 0a2.5 4.3 0 1 0 -5 0Z"
					fill="var(--b)"
					transform="rotate(-32 9.6 6.9)"
				/>
				<path
					d="M11.6 6.3a2.4 4.1 0 1 0 4.8 0a2.4 4.1 0 1 0 -4.8 0Z"
					fill="var(--b)"
					transform="rotate(6 14 6.3)"
				/>
				<path
					d="M6 10.61A9 9 0 0 1 6 18.99C4.4 18 3.4 16.8 2.4 14.8C3.4 12.8 4.4 11.6 6 10.61ZM7.6 9.9A7.6 5.4 0 0 1 11.2 9.41A9 9 0 0 1 11.2 20.19A7.6 5.4 0 0 1 7.6 19.7A9 9 0 0 0 7.6 9.9Z"
					fill="var(--a)"
				/>
				<path
					d="M12.8 9.59A9 9 0 0 1 12.8 20.01C14.6 20 16.4 19.6 17.8 18.6C20 18.4 21.4 16.8 21.4 14.6S19.8 10.8 17.6 10.8C16.2 9.8 14.6 9.4 12.8 9.59ZM17.4 14.2a1 1 0 1 0 2 0a1 1 0 1 0 -2 0Z"
					fill="var(--a)"
					fillRule="evenodd"
				/>
				<path d="M18.6 11C18.8 9.4 19.6 8.4 21 8" {...line(1.5)} />
			</>
		)
	},
	{
		id: "potplayer",
		names: ["potplayer", "pot player"],
		petals: "ten",
		colors: ["#ffe680", "#ffc814", "#a36c00"],
		ink: "#3a2a00",
		symbol: (
			<>
				<path
					d="M2.4 12.8A1.2 1.2 0 0 1 3.6 11.6L4.2 11.6A1.2 1.2 0 0 1 5.4 12.8L5.4 13A1.2 1.2 0 0 1 4.2 14.2L3.6 14.2A1.2 1.2 0 0 1 2.4 13ZM18.6 12.8A1.2 1.2 0 0 1 19.8 11.6L20.4 11.6A1.2 1.2 0 0 1 21.6 12.8L21.6 13A1.2 1.2 0 0 1 20.4 14.2L19.8 14.2A1.2 1.2 0 0 1 18.6 13Z"
					fill="var(--b)"
				/>
				<path
					d="M4.6 10.4H19.4V16.4A4.4 4.4 0 0 1 15 20.8H9A4.4 4.4 0 0 1 4.6 16.4ZM10 13.47A.5 .5 0 0 1 10.75 13.04L14.25 15.07A.5 .5 0 0 1 14.25 15.93L10.75 17.96A.5 .5 0 0 1 10 17.53Z"
					fill="var(--a)"
					fillRule="evenodd"
				/>
				<path
					d="M4.7 8.9C5.4 6.6 8.4 5.6 10.6 5.4A1.6 1.6 0 1 1 13.4 5.4C15.6 5.6 18.6 6.6 19.3 8.9Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "media-player",
		names: [
			"windows media player",
			"reproductor de windows media",
			"reproductor multimedia de windows",
			"reproductor multimedia",
			"wmplayer"
		],
		exe: ["wmplayer"],
		petals: "eight",
		colors: ["#8fd0ff", "#2c7fe0", "#153f8a"],
		symbol: (
			<path
				d="M2.6 6.8A2.8 2.8 0 0 1 5.4 4L18.6 4A2.8 2.8 0 0 1 21.4 6.8L21.4 17.2A2.8 2.8 0 0 1 18.6 20L5.4 20A2.8 2.8 0 0 1 2.6 17.2ZM9.6 9.24A.7 .7 0 0 1 10.66 8.64L15.21 11.4A.7 .7 0 0 1 15.21 12.6L10.66 15.36A.7 .7 0 0 1 9.6 14.76ZM4.3 6.4A.6 .6 0 0 1 4.9 5.8L5.7 5.8A.6 .6 0 0 1 6.3 6.4L6.3 7.6A.6 .6 0 0 1 5.7 8.2L4.9 8.2A.6 .6 0 0 1 4.3 7.6ZM17.7 6.4A.6 .6 0 0 1 18.3 5.8L19.1 5.8A.6 .6 0 0 1 19.7 6.4L19.7 7.6A.6 .6 0 0 1 19.1 8.2L18.3 8.2A.6 .6 0 0 1 17.7 7.6ZM4.3 11.4A.6 .6 0 0 1 4.9 10.8L5.7 10.8A.6 .6 0 0 1 6.3 11.4L6.3 12.6A.6 .6 0 0 1 5.7 13.2L4.9 13.2A.6 .6 0 0 1 4.3 12.6ZM17.7 11.4A.6 .6 0 0 1 18.3 10.8L19.1 10.8A.6 .6 0 0 1 19.7 11.4L19.7 12.6A.6 .6 0 0 1 19.1 13.2L18.3 13.2A.6 .6 0 0 1 17.7 12.6ZM4.3 16.4A.6 .6 0 0 1 4.9 15.8L5.7 15.8A.6 .6 0 0 1 6.3 16.4L6.3 17.6A.6 .6 0 0 1 5.7 18.2L4.9 18.2A.6 .6 0 0 1 4.3 17.6ZM17.7 16.4A.6 .6 0 0 1 18.3 15.8L19.1 15.8A.6 .6 0 0 1 19.7 16.4L19.7 17.6A.6 .6 0 0 1 19.1 18.2L18.3 18.2A.6 .6 0 0 1 17.7 17.6Z"
				fill="var(--a)"
				fillRule="evenodd"
			/>
		)
	},
	{
		id: "clipchamp",
		names: ["clipchamp"],
		petals: "clover",
		colors: ["#7bd0ff", "#3da5f5", "#1d5fa8"],
		symbol: (
			<>
				<path
					d="M3 12.8A2.4 2.4 0 0 1 5.4 10.4L18.6 10.4A2.4 2.4 0 0 1 21 12.8L21 18.6A2.4 2.4 0 0 1 18.6 21L5.4 21A2.4 2.4 0 0 1 3 18.6ZM10.2 13.69A.5 .5 0 0 1 10.96 13.26L14.29 15.27A.5 .5 0 0 1 14.29 16.13L10.96 18.14A.5 .5 0 0 1 10.2 17.71Z"
					fill="var(--a)"
					fillRule="evenodd"
				/>
				<g transform="rotate(-13 4 9.2)">
					<path
						d="M4.13 5.47A1.6 1.6 0 0 1 5.26 5L19.4 5A1.6 1.6 0 0 1 21 6.6L21 8.6A.6 .6 0 0 1 20.4 9.2L3.6 9.2A.6 .6 0 0 1 3 8.6L3 7.26A1.6 1.6 0 0 1 3.47 6.13ZM8.6 5L11.2 5L9.4 9.2L6.8 9.2ZM14.4 5L17 5L15.2 9.2L12.6 9.2Z"
						fill="var(--a)"
						fillRule="evenodd"
					/>
				</g>
			</>
		)
	},
	{
		id: "handbrake",
		names: ["handbrake"],
		petals: "seven",
		colors: ["#ffe07a", "#f5b52a", "#8f5c00"],
		ink: "#3d2400",
		symbol: (
			<>
				<path
					d="M8.1 2.21C9.2 3.5 9.76 4.97 9.66 6.44C10.68 5.15 12.15 4.42 13.8 4.42C13.44 6.62 11.78 8.46 9.39 9.2L8.1 9.2L6.81 9.2C4.42 8.46 2.76 6.62 2.4 4.42C4.05 4.42 5.52 5.15 6.54 6.44C6.44 4.97 7 3.5 8.1 2.21Z"
					fill="var(--a)"
				/>
				<path d="M2.7 15.1a5.4 6.3 0 1 0 10.8 0a5.4 6.3 0 1 0 -10.8 0Z" fill="var(--a)" />
				<path
					d="M6.93 9.52L12.74 16.77M12.74 13.43L6.93 20.68M4.76 10.93L11.44 19.27M11.44 10.93L4.76 19.27M3.46 13.43L9.27 20.68M9.27 9.52L3.46 16.77"
					{...soft(1.1)}
				/>
				<path
					d="M14.6 9.4L21 9.4C21.6 9.4 21.8 10 21.4 10.4L18.7 13.7L18.7 19.5L20 19.5A.95 .95 0 0 1 20 21.4L15.6 21.4A.95 .95 0 0 1 15.6 19.5L16.9 19.5L16.9 13.7L14.2 10.4C13.8 10 14 9.4 14.6 9.4Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "shotcut",
		names: ["shotcut"],
		petals: "six",
		colors: ["#7ef0d0", "#2ec9a6", "#0e6a58"],
		symbol: (
			<>
				<circle cx={7} cy={16.6} r={2.8} {...line(2.2)} />
				<circle cx={17} cy={16.6} r={2.8} {...line(2.2)} />
				<path d="M8.8 14.6 17.4 4.6M15.2 14.6 6.6 4.6" {...line(2.2)} />
			</>
		)
	},
	{
		id: "kdenlive",
		names: ["kdenlive"],
		petals: "eight",
		colors: ["#9be88f", "#4fb84a", "#1d5a1c"],
		symbol: (
			<>
				<circle cx={12} cy={12} r={8.6} {...line(2)} />
				<path d="M9 7.6v8.8M9 12.2l6.2-4.6M11.4 10.6l4.2 5.8" {...line(2.2)} />
			</>
		)
	},
	{
		id: "fl-studio",
		names: ["fl studio", "flstudio"],
		exe: ["fl64"],
		petals: "five",
		colors: ["#ffb347", "#ff7a00", "#8a3b00"],
		symbol: (
			<>
				<circle cx={12} cy={13.4} r={7.2} fill="var(--a)" />
				<path d="M12.4 6.4c.6-2.4 2.4-3.6 4.8-3.4-.4 2.4-2.1 3.6-4.8 3.4Z" fill="var(--b)" />
				<path d="M12 6.2V3.8" {...line(1.8)} />
			</>
		)
	},
	{
		id: "ableton",
		names: ["ableton live", "ableton"],
		petals: "six",
		colors: ["#a3aab8", "#2e333d", "#15181e"],
		symbol: (
			<path
				d="M3 5H3.85A0.4 0.4 0 0 1 4.25 5.4V18.6A0.4 0.4 0 0 1 3.85 19H3A0.4 0.4 0 0 1 2.6 18.6V5.4A0.4 0.4 0 0 1 3 5ZM5.8 5H6.65A0.4 0.4 0 0 1 7.05 5.4V18.6A0.4 0.4 0 0 1 6.65 19H5.8A0.4 0.4 0 0 1 5.4 18.6V5.4A0.4 0.4 0 0 1 5.8 5ZM8.6 5H9.45A0.4 0.4 0 0 1 9.85 5.4V18.6A0.4 0.4 0 0 1 9.45 19H8.6A0.4 0.4 0 0 1 8.2 18.6V5.4A0.4 0.4 0 0 1 8.6 5ZM11.4 5H12.25A0.4 0.4 0 0 1 12.65 5.4V18.6A0.4 0.4 0 0 1 12.25 19H11.4A0.4 0.4 0 0 1 11 18.6V5.4A0.4 0.4 0 0 1 11.4 5ZM14.2 5H21.1A0.4 0.4 0 0 1 21.5 5.4V6.9A0.4 0.4 0 0 1 21.1 7.3H14.2A0.4 0.4 0 0 1 13.8 6.9V5.4A0.4 0.4 0 0 1 14.2 5ZM14.2 8.9H21.1A0.4 0.4 0 0 1 21.5 9.3V10.8A0.4 0.4 0 0 1 21.1 11.2H14.2A0.4 0.4 0 0 1 13.8 10.8V9.3A0.4 0.4 0 0 1 14.2 8.9ZM14.2 12.8H21.1A0.4 0.4 0 0 1 21.5 13.2V14.7A0.4 0.4 0 0 1 21.1 15.1H14.2A0.4 0.4 0 0 1 13.8 14.7V13.2A0.4 0.4 0 0 1 14.2 12.8ZM14.2 16.7H21.1A0.4 0.4 0 0 1 21.5 17.1V18.6A0.4 0.4 0 0 1 21.1 19H14.2A0.4 0.4 0 0 1 13.8 18.6V17.1A0.4 0.4 0 0 1 14.2 16.7Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "reaper",
		names: ["=reaper", "reaper daw"],
		petals: "eight",
		colors: ["#5fd6a2", "#1f9a6c", "#0b4d36"],
		symbol: <path d="M3.6 12.4h3.4l2-4.4 2.6 8.6 2.6-11 2.4 8.4 1.6-1.6h2.2" {...line(2.2)} />
	},
	{
		id: "voicemod",
		names: ["voicemod"],
		petals: "daisy",
		colors: ["#ff7ad9", "#e03fb3", "#7a1a5e"],
		symbol: (
			<path
				d="M12 4.2C15 4.2 17 3.6 18.6 2.9C20 2.3 21.4 3 21.4 4.6C21.6 12.8 18.4 18.6 12 21.4C5.6 18.6 2.4 12.8 2.6 4.6C2.6 3 4 2.3 5.4 2.9C7 3.6 9 4.2 12 4.2ZM13.5 11C13.4 8.4 15.8 6.8 19.3 7C19.1 10 16.7 12 13.5 11ZM10.5 11C10.6 8.4 8.2 6.8 4.7 7C4.9 10 7.3 12 10.5 11ZM12 15.6C14 15.6 16 15 17.4 13.8C17 16.6 14.8 18.4 12 18.4C9.2 18.4 7 16.6 6.6 13.8C8 15 10 15.6 12 15.6Z"
				fill="var(--a)"
				fillRule="evenodd"
			/>
		)
	},
	{
		id: "voicemeeter",
		names: ["voicemeeter", "voicemeeter banana"],
		petals: "seven",
		colors: ["#6fe0d6", "#18a598", "#0a5450"],
		symbol: (
			<>
				<path d="M6 4v16M12 4v16M18 4v16" {...soft(1.8)} />
				<circle cx={6} cy={8} r={2.2} fill="var(--a)" />
				<circle cx={12} cy={15} r={2.2} fill="var(--a)" />
				<circle cx={18} cy={11} r={2.2} fill="var(--a)" />
			</>
		)
	},
	{
		id: "equalizer-apo",
		names: ["equalizer apo", "equalizerapo"],
		petals: "eight",
		colors: ["#ffa0b4", "#ff5a7a", "#8f1f3a"],
		symbol: (
			<>
				<path d="M3.6 16.6c3-.2 3.2-8.4 6.2-8.4s3.4 6.4 6.2 6.4 3.4-6.4 4.4-6.4" {...line(2.2)} />
				<path d="M3.6 12h16.8" {...soft(1.6)} />
			</>
		)
	},
	{
		id: "dolby",
		names: ["dolby access", "dolby atmos", "dolby"],
		petals: "clover",
		colors: ["#8a94a8", "#3a4256", "#161b26"],
		symbol: (
			<>
				<path d="M4.5 7h3.4c3 0 5 2.2 5 5s-2 5-5 5H4.5Z" {...line(2)} />
				<path d="M11.6 7h3.4c3 0 5 2.2 5 5s-2 5-5 5h-3.4Z" {...line(2)} />
			</>
		)
	},
	{
		id: "shazam",
		names: ["shazam"],
		petals: "six",
		colors: ["#5ad0ff", "#0b8cff", "#0a3d9e"],
		symbol: (
			<path
				d="M16.8 8.2C16 6.4 14.2 5.4 12 5.4c-3.2 0-5.4 1.8-5.4 4.1 0 5.4 11.2 2.6 11.2 8 0 2.3-2.3 4.1-5.6 4.1-2.6 0-4.6-1-5.5-2.8"
				{...line(2.8)}
			/>
		)
	},
	{
		id: "podcasts",
		names: ["apple podcasts", "=podcasts"],
		petals: "five",
		colors: ["#c58cff", "#a14dff", "#4b1a8a"],
		symbol: (
			<>
				<rect x={9} y={3.6} width={6} height={10.6} rx={3} fill="var(--a)" />
				<path d="M6.6 11.2a5.4 5.4 0 0 0 10.8 0M12 16.6v3.6M9 20.2h6" {...line(2)} />
				<path d="M4.6 9.4c-.8.9-.8 4.3 0 5.2M19.4 9.4c.8.9.8 4.3 0 5.2" {...soft(1.8)} />
			</>
		)
	},
	{
		id: "audible",
		names: ["audible"],
		petals: "eight",
		colors: ["#ffb347", "#ff8a00", "#8a4a00"],
		symbol: (
			<>
				<path
					d="M3.6 6.4c2.6-1 5.4-1 8.4 1 3-2 5.8-2 8.4-1v11.4c-2.6-1-5.4-1-8.4 1-3-2-5.8-2-8.4-1Z"
					{...line(2)}
				/>
				<path d="M12 7.4v11" {...soft(1.6)} />
			</>
		)
	}
];
