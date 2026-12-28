import type { BloomApp } from "../types";

export const tools: BloomApp[] = [
	{
		id: "everything",
		names: ["everything"],
		exe: ["everything"],
		petals: "six",
		colors: ["#ff9a2e", "#d4540f"],
		symbol: (
			<>
				<path
					d="M9.900 14.100L4.900 19.100"
					fill="none"
					stroke="var(--a)"
					strokeWidth={4.4}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<circle cx="14.4" cy="9.6" r="5.3" fill="none" stroke="var(--a)" strokeWidth={3.3} />
			</>
		)
	},
	{
		id: "winrar",
		names: ["winrar"],
		exe: ["winrar"],
		petals: "clover",
		colors: ["#9d6ee8", "#5a2fb0"],
		symbol: (
			<>
				<path
					d="M5.900 4.65H9V7.15H5.900A1.250 1.250 0 0 1 5.900 4.65ZM15 4.65H20.300V7.15H15ZM5.900 10.75H9V13.25H5.900A1.250 1.250 0 0 1 5.900 10.75ZM15 10.75H20.300V13.25H15ZM5.900 16.85H9V19.35H5.900A1.250 1.250 0 0 1 5.900 16.85ZM15 16.85H20.300V19.35H15Z"
					fill="var(--b)"
				/>
				<path
					d="M9 3.2V4.65H5.900A1.250 1.250 0 0 0 5.900 7.15H9V8.6H5.600A2.700 2.700 0 0 1 5.600 3.2ZM15 3.2H21V4.65H15ZM15 7.15H21V8.6H15ZM9 9.3V10.75H5.900A1.250 1.250 0 0 0 5.900 13.25H9V14.7H5.600A2.700 2.700 0 0 1 5.600 9.3ZM15 9.3H21V10.75H15ZM15 13.25H21V14.7H15ZM9 15.4V16.85H5.900A1.250 1.250 0 0 0 5.900 19.35H9V20.8H5.600A2.700 2.700 0 0 1 5.600 15.4ZM15 15.4H21V16.85H15ZM15 19.35H21V20.8H15Z"
					fill="var(--a)"
				/>
				<path
					fillRule="evenodd"
					d="M10 3.5A1.2 1.2 0 0 1 11.2 2.3L12.8 2.3A1.2 1.2 0 0 1 14 3.5L14 20.5A1.2 1.2 0 0 1 12.8 21.7L11.2 21.7A1.2 1.2 0 0 1 10 20.5ZM11.15 10.7A0.5 0.5 0 0 1 11.65 10.2L12.35 10.2A0.5 0.5 0 0 1 12.85 10.7L12.85 13.3A0.5 0.5 0 0 1 12.35 13.8L11.65 13.8A0.5 0.5 0 0 1 11.15 13.3Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "7zip",
		names: ["7-zip", "7zip"],
		exe: ["7zfm", "7zg"],
		petals: "clover",
		colors: ["#3f7fd0", "#17407f"],
		symbol: (
			<>
				<path
					d="M2.9 4.7A0.5 0.5 0 0 1 3.4 4.2L14.5 4.2A0.5 0.5 0 0 1 15 4.7L15 7.58A0.5 0.5 0 0 1 14.94 7.81L8.84 19.53A0.5 0.5 0 0 1 8.4 19.8L5.39 19.8A0.5 0.5 0 0 1 4.94 19.08L9.96 8.62A0.5 0.5 0 0 0 9.51 7.9L3.4 7.9A0.5 0.5 0 0 1 2.9 7.4Z"
					fill="var(--a)"
				/>
				<path
					d="M14 11.3A0.4 0.4 0 0 1 14.4 10.9L20.9 10.9A0.4 0.4 0 0 1 21.3 11.3L21.3 13.32A0.4 0.4 0 0 1 21.17 13.62L17.97 16.5A0.4 0.4 0 0 0 18.24 17.2L20.9 17.2A0.4 0.4 0 0 1 21.3 17.6L21.3 19.4A0.4 0.4 0 0 1 20.9 19.8L13.4 19.8A0.4 0.4 0 0 1 13 19.4L13 17.38A0.4 0.4 0 0 1 13.14 17.08L16.41 14.2A0.4 0.4 0 0 0 16.14 13.5L14.4 13.5A0.4 0.4 0 0 1 14 13.1Z"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "peazip",
		names: ["peazip"],
		exe: ["peazip"],
		petals: "five",
		colors: ["#9ee06a", "#3f9a34"],
		symbol: (
			<g transform="rotate(-32 12 12)">
				<path
					fillRule="evenodd"
					d="M1.900 11.900C4.700 7.600 8.200 6.100 12 6.100S19.300 7.600 22.100 11.900C19.300 16.200 15.800 17.700 12 17.700S4.700 16.200 1.900 11.900ZM4.900 11.900C6.900 14.500 9.300 15.600 12 15.600S17.100 14.500 19.100 11.900C17.100 9.300 14.700 8.200 12 8.200S6.900 9.300 4.900 11.900Z"
					fill="var(--a)"
				/>
				<circle cx="12" cy="11.9" r="2.6" fill="var(--a)" />
				<circle cx="7.5" cy="11.9" r="1.6" fill="var(--b)" />
				<circle cx="16.5" cy="11.9" r="1.6" fill="var(--b)" />
			</g>
		)
	},
	{
		id: "nanazip",
		names: ["nanazip"],
		exe: ["nanazip"],
		petals: "six",
		colors: ["#f7a8c9", "#d2487e"],
		symbol: (
			<>
				<path
					d="M5.16 5.29A0.5 0.5 0 0 1 5.57 4.5L8.44 4.5A0.5 0.5 0 0 1 8.85 4.71L18.84 18.71A0.5 0.5 0 0 1 18.43 19.5L15.56 19.5A0.5 0.5 0 0 1 15.15 19.29Z"
					fill="var(--b)"
				/>
				<path
					d="M4.2 5.3A0.8 0.8 0 0 1 5 4.5L7.3 4.5A0.8 0.8 0 0 1 8.1 5.3L8.1 18.7A0.8 0.8 0 0 1 7.3 19.5L5 19.5A0.8 0.8 0 0 1 4.2 18.7ZM15.9 5.3A0.8 0.8 0 0 1 16.7 4.5L19 4.5A0.8 0.8 0 0 1 19.8 5.3L19.8 18.7A0.8 0.8 0 0 1 19 19.5L16.7 19.5A0.8 0.8 0 0 1 15.9 18.7Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "qbittorrent",
		names: ["qbittorrent"],
		exe: ["qbittorrent"],
		petals: "six",
		colors: ["#4c9be8", "#1f5fa8"],
		symbol: (
			<>
				<circle cx="7" cy="12" r="3" fill="none" stroke="var(--a)" strokeWidth={2.3} />
				<path
					d="M10.100 8.900V19.700"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.3}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<circle cx="17" cy="12" r="3" fill="none" stroke="var(--a)" strokeWidth={2.3} />
				<path
					d="M13.900 4.300V15.100"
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
		id: "utorrent",
		names: ["utorrent"],
		exe: ["utorrent"],
		petals: "seven",
		colors: ["#5fc04a", "#2a8a2a"],
		symbol: (
			<>
				<path
					d="M5.900 5.200V20.200"
					fill="none"
					stroke="var(--a)"
					strokeWidth={3.5}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M5.900 5.200V10.900A4.700 4.700 0 0 0 15.300 10.900V5.200V13.200C15.300 15.200 16.500 15.900 18.400 15.500"
					fill="none"
					stroke="var(--a)"
					strokeWidth={3.5}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "bittorrent",
		names: ["bittorrent"],
		exe: ["bittorrent"],
		petals: "eight",
		colors: ["#a9a2f5", "#4a3fb8"],
		symbol: (
			<>
				<path
					d="M6.900 4.500V19.300"
					fill="none"
					stroke="var(--a)"
					strokeWidth={3.5}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<circle cx="12.7" cy="13.9" r="5.3" fill="none" stroke="var(--a)" strokeWidth={3.3} />
				<circle cx="12.7" cy="13.9" r="1.8" fill="var(--b)" />
				<path
					d="M13.300 4.800A9.100 9.100 0 0 1 19.900 8.100"
					fill="none"
					stroke="var(--b)"
					strokeWidth={2.1}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "transmission",
		names: ["=transmission"],
		petals: "clover",
		colors: ["#ff8a7a", "#c2281f"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M3 17A2.3 2.3 0 0 1 5.3 14.7L18.7 14.7A2.3 2.3 0 0 1 21 17L21 18.9A2.3 2.3 0 0 1 18.7 21.2L5.3 21.2A2.3 2.3 0 0 1 3 18.9ZM6.900 17.150A.800.800 0 0 0 6.900 18.750H8.900A.800.800 0 0 0 8.900 17.150ZM15.100 17.150A.800.800 0 0 0 15.100 18.750H17.100A.800.800 0 0 0 17.100 17.150Z"
					fill="var(--b)"
				/>
				<path
					d="M12 9V17.800"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.8}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M8.700 2.700H15.300A2.600 2.600 0 0 1 17.800 5.900L17.300 8.100A2.600 2.600 0 0 1 14.800 10.100H9.200A2.600 2.600 0 0 1 6.700 8.100L6.200 5.900A2.600 2.600 0 0 1 8.700 2.700Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "jdownloader",
		names: ["jdownloader"],
		petals: "five",
		colors: ["#4aa8ee", "#1d62b8"],
		symbol: (
			<>
				<path
					d="M9.9 3.7A0.8 0.8 0 0 1 10.7 2.9L13.3 2.9A0.8 0.8 0 0 1 14.1 3.7L14.1 8.1A0.8 0.8 0 0 0 14.9 8.9L16.83 8.9A0.8 0.8 0 0 1 17.4 10.25L12.58 15.3A0.8 0.8 0 0 1 11.42 15.3L6.6 10.25A0.8 0.8 0 0 1 7.17 8.9L9.1 8.9A0.8 0.8 0 0 0 9.9 8.1Z"
					fill="var(--a)"
				/>
				<path
					d="M4.200 15.700V18A2.500 2.500 0 0 0 6.700 20.500H17.300A2.500 2.500 0 0 0 19.800 18V15.700"
					fill="none"
					stroke="var(--b)"
					strokeWidth={2.4}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "idm",
		names: ["internet download manager", "=idm"],
		petals: "eight",
		colors: ["#6fd0a0", "#1f8a5c"],
		symbol: (
			<>
				<path
					d="M9.85 17.77A7.5 7.5 0 1 1 17.99 9.91"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M10.500 2.900C7.900 4.900 6.800 7.500 6.800 10.300S7.900 15.700 10.500 17.700M10.500 2.900C12.700 4.600 13.900 6.900 14.100 10.300M3.100 10.300H14.100"
					fill="none"
					stroke="var(--a)"
					strokeWidth={1.8}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M17 12.700V20M12.900 16.200L17 20.300L21.100 16.200"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.7}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "free-download-manager",
		names: ["free download manager", "=fdm"],
		petals: "six",
		colors: ["#5ad0b8", "#1b8a7a"],
		symbol: (
			<path
				fillRule="evenodd"
				d="M5 3.900H8.800C9.400 3.900 10 4.100 10.400 4.600L11.700 5.900C12.100 6.300 12.500 6.500 13 6.500H19A2.300 2.300 0 0 1 21.300 8.800V17.800A2.300 2.300 0 0 1 19 20.100H5A2.300 2.300 0 0 1 2.700 17.800V6.200A2.300 2.300 0 0 1 5 3.900ZM10.7 9.2A0.5 0.5 0 0 1 11.2 8.7L12.8 8.7A0.5 0.5 0 0 1 13.3 9.2L13.3 12A0.5 0.5 0 0 0 13.8 12.5L15.35 12.5A0.5 0.5 0 0 1 15.71 13.34L12.36 16.91A0.5 0.5 0 0 1 11.64 16.91L8.29 13.34A0.5 0.5 0 0 1 8.65 12.5L10.2 12.5A0.5 0.5 0 0 0 10.7 12Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "wallpaper-engine",
		names: ["wallpaper engine"],
		exe: ["wallpaper32", "wallpaper64"],
		petals: "daisy",
		colors: ["#4aa8ff", "#0b4fd0"],
		symbol: (
			<>
				<path
					d="M8.600 5.900V5.500A2.700 2.700 0 0 1 11.300 2.900H18.500A2.700 2.700 0 0 1 21.200 5.500V12.700A2.700 2.700 0 0 1 18.500 15.400H18.100"
					fill="none"
					stroke="var(--b)"
					strokeWidth={2}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M15.400 18.100V18.500A2.700 2.700 0 0 1 12.700 21.100H5.500A2.700 2.700 0 0 1 2.900 18.500V11.300A2.700 2.700 0 0 1 5.500 8.600H5.900"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					fillRule="evenodd"
					d="M10.84 7.89A0.35 0.35 0 0 0 11.06 7.61L11.17 6.66A0.35 0.35 0 0 1 11.52 6.36L12.48 6.36A0.35 0.35 0 0 1 12.83 6.66L12.94 7.61A0.35 0.35 0 0 0 13.16 7.89L14.09 8.28A0.35 0.35 0 0 0 14.44 8.23L15.19 7.64A0.35 0.35 0 0 1 15.65 7.67L16.33 8.35A0.35 0.35 0 0 1 16.36 8.81L15.77 9.56A0.35 0.35 0 0 0 15.72 9.91L16.11 10.84A0.35 0.35 0 0 0 16.39 11.06L17.34 11.17A0.35 0.35 0 0 1 17.64 11.52L17.64 12.48A0.35 0.35 0 0 1 17.34 12.83L16.39 12.94A0.35 0.35 0 0 0 16.11 13.16L15.72 14.09A0.35 0.35 0 0 0 15.77 14.44L16.36 15.19A0.35 0.35 0 0 1 16.33 15.65L15.65 16.33A0.35 0.35 0 0 1 15.19 16.36L14.44 15.77A0.35 0.35 0 0 0 14.09 15.72L13.16 16.11A0.35 0.35 0 0 0 12.94 16.39L12.83 17.34A0.35 0.35 0 0 1 12.48 17.64L11.52 17.64A0.35 0.35 0 0 1 11.17 17.34L11.06 16.39A0.35 0.35 0 0 0 10.84 16.11L9.91 15.72A0.35 0.35 0 0 0 9.56 15.77L8.81 16.36A0.35 0.35 0 0 1 8.35 16.33L7.67 15.65A0.35 0.35 0 0 1 7.64 15.19L8.23 14.44A0.35 0.35 0 0 0 8.28 14.09L7.89 13.16A0.35 0.35 0 0 0 7.61 12.94L6.66 12.83A0.35 0.35 0 0 1 6.36 12.48L6.36 11.52A0.35 0.35 0 0 1 6.66 11.17L7.61 11.06A0.35 0.35 0 0 0 7.89 10.84L8.28 9.91A0.35 0.35 0 0 0 8.23 9.56L7.64 8.81A0.35 0.35 0 0 1 7.67 8.35L8.35 7.67A0.35 0.35 0 0 1 8.81 7.64L9.56 8.23A0.35 0.35 0 0 0 9.91 8.28ZM10.1 12a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0 -3.8 0Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "lively-wallpaper",
		names: ["lively wallpaper"],
		exe: ["lively"],
		petals: "sun",
		colors: ["#5ce0b4", "#18907a"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M2.6 6.7A2.7 2.7 0 0 1 5.3 4L18.7 4A2.7 2.7 0 0 1 21.4 6.7L21.4 14.5A2.7 2.7 0 0 1 18.7 17.2L5.3 17.2A2.7 2.7 0 0 1 2.6 14.5ZM4.800 11.100V7.300A1.100 1.100 0 0 1 5.900 6.200H18.100A1.100 1.100 0 0 1 19.200 7.300V9.300C16.800 7.700 14.500 8.200 12.100 10.100S7.200 12.500 4.800 11.100Z"
					fill="var(--a)"
				/>
				<path
					d="M8.200 20.300H15.800"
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
		id: "windhawk",
		names: ["windhawk"],
		exe: ["windhawk"],
		petals: "seven",
		colors: ["#4fc3e8", "#16708f"],
		symbol: (
			<>
				<path
					d="M11.62 21.26C11.53 20.92 11.31 19.77 11.04 19.19C10.78 18.61 10.46 18.18 10.04 17.78C9.62 17.37 9.13 17.05 8.52 16.78C7.91 16.51 7.19 16.3 6.37 16.16C5.56 16.02 4.08 15.99 3.62 15.95A1.25 1.25 0 0 1 3.58 13.45C4.1 13.47 5.74 13.42 6.74 13.55C7.74 13.67 8.69 13.86 9.56 14.2C10.43 14.54 11.27 14.99 11.97 15.58C12.67 16.18 13.29 16.93 13.76 17.79C14.23 18.65 14.61 20.25 14.78 20.74A1.6 1.6 0 0 1 11.62 21.26Z"
					fill="var(--b)"
				/>
				<path
					d="M11.62 20.76C11.75 20.33 12.07 18.98 12.43 18.18C12.79 17.38 13.26 16.68 13.76 15.97C14.26 15.26 14.83 14.62 15.43 13.91C16.03 13.2 16.68 12.51 17.36 11.7C18.03 10.9 19.13 9.51 19.49 9.07A1.25 1.25 0 0 1 21.51 10.53C21.16 11.01 20.05 12.52 19.4 13.38C18.74 14.23 18.12 14.97 17.58 15.68C17.04 16.39 16.56 17.01 16.17 17.63C15.78 18.25 15.47 18.8 15.24 19.4C15.01 20 14.86 20.93 14.78 21.24A1.6 1.6 0 0 1 11.62 20.76Z"
					fill="var(--b)"
				/>
				<path
					d="M11.52 21.23C11.41 20.7 11.16 18.98 10.87 18.03C10.59 17.08 10.24 16.29 9.81 15.53C9.38 14.77 8.88 14.13 8.29 13.47C7.7 12.82 7.02 12.23 6.24 11.62C5.47 11.01 4.07 10.12 3.63 9.81A1.3 1.3 0 0 1 4.97 7.59C5.45 7.89 6.97 8.75 7.88 9.39C8.78 10.04 9.62 10.68 10.38 11.43C11.14 12.19 11.84 12.99 12.43 13.92C13.02 14.85 13.54 15.86 13.94 17C14.35 18.14 14.73 20.14 14.88 20.77A1.7 1.7 0 0 1 11.52 21.23ZM11.5 21.05C11.47 20.4 11.42 18.42 11.3 17.19C11.18 15.95 11.01 14.79 10.8 13.65C10.59 12.52 10.33 11.44 10.04 10.38C9.75 9.32 9.42 8.3 9.06 7.29C8.71 6.28 8.11 4.83 7.91 4.33A1.3 1.3 0 0 1 10.29 3.27C10.51 3.77 11.22 5.26 11.64 6.3C12.07 7.35 12.47 8.41 12.83 9.53C13.2 10.65 13.53 11.8 13.81 13.01C14.09 14.22 14.34 15.48 14.52 16.8C14.7 18.12 14.84 20.26 14.9 20.95A1.7 1.7 0 0 1 11.5 21.05ZM11.5 20.98C11.55 20.29 11.64 18.19 11.77 16.89C11.91 15.59 12.08 14.37 12.29 13.19C12.51 12 12.76 10.88 13.04 9.78C13.32 8.67 13.63 7.62 13.97 6.57C14.31 5.52 14.89 3.98 15.07 3.47A1.3 1.3 0 0 1 17.53 4.33C17.37 4.84 16.89 6.34 16.62 7.36C16.34 8.38 16.1 9.39 15.88 10.44C15.67 11.49 15.48 12.54 15.34 13.66C15.19 14.78 15.08 15.93 15 17.16C14.93 18.38 14.92 20.38 14.9 21.02A1.7 1.7 0 0 1 11.5 20.98Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "rainmeter",
		names: ["rainmeter"],
		exe: ["rainmeter"],
		petals: "six",
		colors: ["#4f7fbf", "#1d3d70"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M12 2.200C14.700 5.600 19.500 9.700 19.500 14.300A7.500 7.500 0 0 1 4.500 14.300C4.500 9.700 9.300 5.600 12 2.200ZM6.98 13.95A5.2 5.2 0 0 1 17.02 13.95L15.28 14.42A3.4 3.4 0 0 0 8.72 14.42Z"
					fill="var(--a)"
				/>
				<path d="M13.03 16.57A1.350 1.350 0 1 1 10.97 14.83L15.08 11.76Z" fill="var(--b)" />
			</>
		)
	},
	{
		id: "powertoys",
		names: ["powertoys", "power toys", "microsoft powertoys"],
		exe: ["powertoys"],
		petals: "clover",
		colors: ["#7aa6ff", "#3457d5"],
		symbol: (
			<>
				<path
					d="M12.88 4.39A0.6 0.6 0 0 0 13.38 4.12L14.05 3.1A0.6 0.6 0 0 1 14.78 2.88L16.48 3.58A0.6 0.6 0 0 1 16.84 4.26L16.59 5.45A0.6 0.6 0 0 0 16.76 6L18 7.24A0.6 0.6 0 0 0 18.55 7.41L19.74 7.16A0.6 0.6 0 0 1 20.42 7.52L21.12 9.22A0.6 0.6 0 0 1 20.9 9.95L19.88 10.62A0.6 0.6 0 0 0 19.61 11.12L19.61 12.88A0.6 0.6 0 0 0 19.88 13.38L20.9 14.05A0.6 0.6 0 0 1 21.12 14.78L20.42 16.48A0.6 0.6 0 0 1 19.74 16.84L18.55 16.59A0.6 0.6 0 0 0 18 16.76L16.76 18A0.6 0.6 0 0 0 16.59 18.55L16.84 19.74A0.6 0.6 0 0 1 16.48 20.42L14.78 21.12A0.6 0.6 0 0 1 14.05 20.9L13.38 19.88A0.6 0.6 0 0 0 12.88 19.61L11.12 19.61A0.6 0.6 0 0 0 10.62 19.88L9.95 20.9A0.6 0.6 0 0 1 9.22 21.12L7.52 20.42A0.6 0.6 0 0 1 7.16 19.74L7.41 18.55A0.6 0.6 0 0 0 7.24 18L6 16.76A0.6 0.6 0 0 0 5.45 16.59L4.26 16.84A0.6 0.6 0 0 1 3.58 16.48L2.88 14.78A0.6 0.6 0 0 1 3.1 14.05L4.12 13.38A0.6 0.6 0 0 0 4.39 12.88L4.39 11.12A0.6 0.6 0 0 0 4.12 10.62L3.1 9.95A0.6 0.6 0 0 1 2.88 9.22L3.58 7.52A0.6 0.6 0 0 1 4.26 7.16L5.45 7.41A0.6 0.6 0 0 0 6 7.24L7.24 6A0.6 0.6 0 0 0 7.41 5.45L7.16 4.26A0.6 0.6 0 0 1 7.52 3.58L9.22 2.88A0.6 0.6 0 0 1 9.95 3.1L10.62 4.12A0.6 0.6 0 0 0 11.12 4.39Z"
					fill="var(--b)"
				/>
				<path
					d="M13.52 6.01A0.6 0.6 0 0 0 12.45 5.54L7.26 12.13A0.6 0.6 0 0 0 7.74 13.1L10.27 13.1A0.6 0.6 0 0 1 10.86 13.81L10.07 17.88A0.6 0.6 0 0 0 11.13 18.36L16.73 11.27A0.6 0.6 0 0 0 16.26 10.3L13.51 10.3A0.6 0.6 0 0 1 12.92 9.6Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "autohotkey",
		names: ["autohotkey", "=ahk"],
		exe: ["autohotkey"],
		petals: "clover",
		colors: ["#6cc23e", "#23751a"],
		symbol: (
			<>
				<path
					d="M5.500 3H18.500A2.700 2.700 0 0 1 21.200 5.700V18.300A2.700 2.700 0 0 1 18.500 21H5.500A2.700 2.700 0 0 1 2.800 18.300V5.700A2.700 2.700 0 0 1 5.500 3Z"
					fill="var(--b)"
				/>
				<path
					fillRule="evenodd"
					d="M4.6 5.5A2.5 2.5 0 0 1 7.1 3L16.9 3A2.5 2.5 0 0 1 19.4 5.5L19.4 15.3A2.5 2.5 0 0 1 16.9 17.8L7.1 17.8A2.5 2.5 0 0 1 4.6 15.3ZM7.9 6.2A0.3 0.3 0 0 1 8.2 5.9L10.3 5.9A0.3 0.3 0 0 1 10.6 6.2L10.6 8.8A0.3 0.3 0 0 0 10.9 9.1L13.1 9.1A0.3 0.3 0 0 0 13.4 8.8L13.4 6.2A0.3 0.3 0 0 1 13.7 5.9L15.8 5.9A0.3 0.3 0 0 1 16.1 6.2L16.1 14.6A0.3 0.3 0 0 1 15.8 14.9L13.7 14.9A0.3 0.3 0 0 1 13.4 14.6L13.4 12A0.3 0.3 0 0 0 13.1 11.7L10.9 11.7A0.3 0.3 0 0 0 10.6 12L10.6 14.6A0.3 0.3 0 0 1 10.3 14.9L8.2 14.9A0.3 0.3 0 0 1 7.9 14.6Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "virtualbox",
		names: ["virtualbox", "oracle vm virtualbox"],
		exe: ["virtualbox", "vboxmanage"],
		petals: "six",
		colors: ["#3a9be0", "#1a5fa0"],
		symbol: (
			<>
				<path
					d="M2.64 4.51A0.4 0.4 0 0 1 3.02 4L6.39 4A0.4 0.4 0 0 1 6.78 4.3L9.12 13.43A0.4 0.4 0 0 0 9.9 13.43L10.42 11.5A0.4 0.4 0 0 1 10.81 11.2L13.98 11.2A0.4 0.4 0 0 1 14.36 11.71L12.18 19.71A0.4 0.4 0 0 1 11.79 20L7.2 20A0.4 0.4 0 0 1 6.82 19.71Z"
					fill="var(--a)"
				/>
				<path
					d="M15.62 11.49A0.4 0.4 0 0 1 16 11.2L20.9 11.2A0.4 0.4 0 0 1 21.3 11.6L21.3 19.6A0.4 0.4 0 0 1 20.9 20L13.83 20A0.4 0.4 0 0 1 13.44 19.49L14.22 16.69A0.4 0.4 0 0 1 14.6 16.4L17.1 16.4A0.4 0.4 0 0 0 17.5 16L17.5 15.2A0.4 0.4 0 0 0 17.1 14.8L15.23 14.8A0.4 0.4 0 0 1 14.84 14.29Z"
					fill="var(--a)"
				/>
				<path
					fillRule="evenodd"
					d="M13.02 4.29A0.4 0.4 0 0 1 13.4 4L20.9 4A0.4 0.4 0 0 1 21.3 4.4L21.3 9.3A0.4 0.4 0 0 1 20.9 9.7L12.03 9.7A0.4 0.4 0 0 1 11.64 9.19ZM15.88 6.47A0.1 0.1 0 0 1 15.97 6.4L18.3 6.4A0.1 0.1 0 0 1 18.4 6.5L18.4 7.3A0.1 0.1 0 0 1 18.3 7.4L15.73 7.4A0.1 0.1 0 0 1 15.64 7.27Z"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "vmware",
		names: ["vmware", "vmware workstation", "vmware player"],
		exe: ["vmware", "vmplayer", "vmware-workstation"],
		petals: "clover",
		colors: ["#a7b9cc", "#4e6580"],
		symbol: (
			<>
				<path
					d="M14.600 11.400V5.700A2.300 2.300 0 0 0 12.300 3.400H5.700A2.300 2.300 0 0 0 3.400 5.700V12.300A2.300 2.300 0 0 0 5.700 14.600H7.600M11.400 14.600H12.300A2.300 2.300 0 0 0 14.600 12.300"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.5}
					strokeLinejoin="round"
				/>
				<path
					d="M9.400 12.600V18.300A2.300 2.300 0 0 0 11.700 20.600H18.300A2.300 2.300 0 0 0 20.600 18.300V11.700A2.300 2.300 0 0 0 18.300 9.400H16.400M12.600 9.400H11.700A2.300 2.300 0 0 0 9.400 11.700"
					fill="none"
					stroke="var(--b)"
					strokeWidth={2.5}
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "hyper-v",
		names: ["hyper-v", "hyper v", "hyperv"],
		petals: "seven",
		colors: ["#5fb4f7", "#1f5fb0"],
		symbol: (
			<>
				<rect
					x="3.5"
					y="5"
					width="17"
					height="14"
					rx="2"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2}
				/>
				<rect x="3.5" y="5" width="17" height="3.6" rx="1.4" fill="var(--a)" />
				<rect x="6" y="10.4" width="5.2" height="6.4" rx="0.8" fill="var(--b)" />
				<rect x="12.8" y="10.4" width="5.2" height="6.4" rx="0.8" fill="var(--b)" />
			</>
		)
	},
	{
		id: "wsl",
		names: ["wsl", "windows subsystem for linux", "=ubuntu"],
		exe: ["wsl", "wslservice"],
		petals: "eight",
		colors: ["#5f78e6", "#2a3aa0"],
		symbol: (
			<>
				<path
					d="M8.900 19.100C10.200 19.100 11.100 19.700 11.100 20.500S10.100 21.700 8.300 21.700S5 21.200 5 20.400S7.300 19.100 8.900 19.100ZM15.100 19.100C13.800 19.100 12.900 19.700 12.900 20.500S13.900 21.700 15.700 21.700S19 21.200 19 20.400S16.700 19.100 15.100 19.100Z"
					fill="var(--b)"
				/>
				<path
					fillRule="evenodd"
					d="M12 2.300C15.300 2.300 17.100 4.700 17.100 7.800C17.100 9.600 17.500 10.700 18.500 12C19.900 13.800 20.900 15.500 20.900 17.300C20.900 18.300 19.800 18.400 18.900 17.700C18.500 18.700 17.900 19.500 17 20.200H7C6.100 19.500 5.500 18.700 5.100 17.700C4.200 18.400 3.100 18.300 3.100 17.300C3.100 15.500 4.100 13.800 5.500 12C6.500 10.700 6.900 9.600 6.900 7.800C6.900 4.700 8.700 2.300 12 2.300ZM12 6.500C11.500 5.300 10.500 4.900 9.700 5.300C8.500 5.900 8.500 7.700 9.300 8.700C9.800 9.400 9.700 10.300 9.100 11.300C7.900 13.200 7.400 14.600 7.400 16C7.400 18.300 9.300 19.200 12 19.200S16.600 18.300 16.600 16C16.600 14.600 16.100 13.200 14.900 11.300C14.300 10.300 14.200 9.400 14.700 8.700C15.500 7.700 15.500 5.900 14.300 5.300C13.500 4.900 12.500 5.300 12 6.500Z"
					fill="var(--a)"
				/>
				<path
					d="M12 7.700L14.300 9.100L12.600 10.700C12.300 11 11.700 11 11.400 10.700L9.700 9.100Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "anydesk",
		names: ["anydesk"],
		exe: ["anydesk"],
		petals: "eight",
		colors: ["#ff7a55", "#e2321d"],
		symbol: (
			<path
				d="M3.05 12.35A0.5 0.5 0 0 1 3.05 11.65L8.75 5.95A0.5 0.5 0 0 1 9.45 5.95L15.15 11.65A0.5 0.5 0 0 1 15.15 12.35L9.45 18.05A0.5 0.5 0 0 1 8.75 18.05ZM14.92 5.98A0.4 0.4 0 0 1 15.48 5.98L21.22 11.72A0.4 0.4 0 0 1 21.22 12.28L15.48 18.02A0.4 0.4 0 0 1 14.92 18.02L13.33 16.43A0.4 0.4 0 0 1 13.33 15.87L16.92 12.28A0.4 0.4 0 0 0 16.92 11.72L13.33 8.13A0.4 0.4 0 0 1 13.33 7.57Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "teamviewer",
		names: ["teamviewer"],
		exe: ["teamviewer"],
		petals: "seven",
		colors: ["#4fb8ff", "#0b6fc9"],
		symbol: (
			<path
				fillRule="evenodd"
				d="M2.7 12a9.3 9.3 0 1 0 18.6 0a9.3 9.3 0 1 0 -18.6 0ZM4.91 12.31A0.45 0.45 0 0 1 4.91 11.69L8.13 8.39A0.45 0.45 0 0 1 8.9 8.7L8.9 10.05A0.45 0.45 0 0 0 9.35 10.5L14.65 10.5A0.45 0.45 0 0 0 15.1 10.05L15.1 8.7A0.45 0.45 0 0 1 15.87 8.39L19.09 11.69A0.45 0.45 0 0 1 19.09 12.31L15.87 15.61A0.45 0.45 0 0 1 15.1 15.3L15.1 13.95A0.45 0.45 0 0 0 14.65 13.5L9.35 13.5A0.45 0.45 0 0 0 8.9 13.95L8.9 15.3A0.45 0.45 0 0 1 8.13 15.61Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "rustdesk",
		names: ["rustdesk"],
		exe: ["rustdesk"],
		petals: "eight",
		colors: ["#f0823a", "#c4501a"],
		symbol: (
			<path
				d="M7 4 18 11l-5 1.3 3 5.7-2.6 1.4-3-5.6L7 17z"
				fill="var(--a)"
				strokeLinejoin="round"
			/>
		)
	},
	{
		id: "crd",
		names: ["chrome remote desktop", "escritorio remoto de chrome", "crd"],
		petals: "six",
		colors: ["#4fb0ff", "#1f5bc4"],
		symbol: (
			<>
				<path
					d="M10.700 3H19A2.400 2.400 0 0 1 21.400 5.400V13.400A2.400 2.400 0 0 1 19 15.800H18.300V8.900A2.400 2.400 0 0 0 15.900 6.500H8.300V5.400A2.400 2.400 0 0 1 10.700 3Z"
					fill="var(--b)"
				/>
				<path
					fillRule="evenodd"
					d="M2.6 10.1A2.3 2.3 0 0 1 4.9 7.8L14.6 7.8A2.3 2.3 0 0 1 16.9 10.1L16.9 18.7A2.3 2.3 0 0 1 14.6 21L4.9 21A2.3 2.3 0 0 1 2.6 18.7ZM4.750 18.900A5 5 0 0 1 14.750 18.900H12.550A2.800 2.800 0 0 0 6.950 18.900ZM8.250 18.900A1.500 1.500 0 0 1 11.250 18.900Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "nvidia",
		names: ["nvidia app", "geforce experience", "nvidia"],
		petals: "clover",
		colors: ["#8fd81a", "#3e8a00"],
		symbol: (
			<path
				fillRule="evenodd"
				d="M2.6 12Q10.9 0.6 19.2 12Q10.9 23.4 2.6 12ZM5.8 12Q10.9 5.8 16 12Q10.9 18.2 5.8 12ZM9.15 12a1.75 1.75 0 1 0 3.5 0a1.75 1.75 0 1 0 -3.5 0ZM10.9 5.4H19.6A1.8 1.8 0 0 1 21.4 7.2V16.8A1.8 1.8 0 0 1 19.6 18.6H10.9Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "nvidia-control-panel",
		names: ["nvidia control panel", "panel de control de nvidia"],
		petals: "eight",
		colors: ["#a6e35a", "#4a9a14"],
		symbol: (
			<>
				<path
					d="M4 7.2h16M4 12h16M4 16.8h16"
					stroke="var(--b)"
					strokeWidth={2}
					strokeLinecap="round"
				/>
				<circle cx="15.2" cy="7.2" r="2.4" fill="var(--a)" />
				<circle cx="8.4" cy="12" r="2.4" fill="var(--a)" />
				<circle cx="16.4" cy="16.8" r="2.4" fill="var(--a)" />
			</>
		)
	},
	{
		id: "amd-software",
		names: ["amd software", "amd radeon software", "adrenalin"],
		petals: "clover",
		colors: ["#ff5a4d", "#c4161c"],
		symbol: (
			<>
				<path
					d="M5 17.5 12 6.5l7 11"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.6}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path d="M8.6 14h6.8" stroke="var(--b)" strokeWidth={2.2} strokeLinecap="round" />
			</>
		)
	},
	{
		id: "intel-graphics",
		names: ["intel graphics", "intel arc", "intel graphics command center"],
		petals: "eight",
		colors: ["#3ea6ff", "#0a5fb4"],
		symbol: (
			<>
				<rect
					x="3.5"
					y="4.5"
					width="17"
					height="12"
					rx="2"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2}
				/>
				<path d="M9 19.8h6M12 16.5v3.3" stroke="var(--a)" strokeWidth={2} strokeLinecap="round" />
				<rect x="6.5" y="11.5" width="2.6" height="3.6" rx="0.6" fill="var(--b)" />
				<rect x="10.7" y="9" width="2.6" height="6.1" rx="0.6" fill="var(--a)" />
				<rect x="14.9" y="7" width="2.6" height="8.1" rx="0.6" fill="var(--b)" />
			</>
		)
	},
	{
		id: "msi-afterburner",
		names: ["msi afterburner", "afterburner"],
		exe: ["msiafterburner"],
		petals: "five",
		colors: ["#ff9a3c", "#cc4a10"],
		symbol: (
			<>
				<path d="M4 4v16h16" fill="none" stroke="var(--b)" strokeWidth={2} strokeLinecap="round" />
				<path
					d="M6.8 16 11 11.2l3 2.6 4.4-6.2"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.4}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "hwinfo",
		names: ["hwinfo", "hwinfo64"],
		exe: ["hwinfo", "hwinfo64"],
		petals: "seven",
		colors: ["#9ecbee", "#3f6f96"],
		symbol: (
			<>
				<path
					d="M9.200 3.700V4.900M14.800 3.700V4.900M9.200 19.100V20.300M14.800 19.100V20.300M3.700 9.200H4.900M3.700 14.800H4.900M19.100 9.200H20.300M19.100 14.800H20.300"
					fill="none"
					stroke="var(--b)"
					strokeWidth={2.4}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					fillRule="evenodd"
					d="M5.3 8A2.7 2.7 0 0 1 8 5.3L16 5.3A2.7 2.7 0 0 1 18.7 8L18.7 16A2.7 2.7 0 0 1 16 18.7L8 18.7A2.7 2.7 0 0 1 5.3 16ZM10.65 8.6a1.35 1.35 0 1 0 2.7 0a1.35 1.35 0 1 0 -2.7 0ZM10.750 11.900A1.250 1.250 0 0 1 13.250 11.900V15.400A1.250 1.250 0 0 1 10.750 15.400Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "cpu-z",
		names: ["cpu-z", "cpuz"],
		exe: ["cpuz"],
		petals: "six",
		colors: ["#5aa9e6", "#2a6aa8"],
		symbol: (
			<>
				<rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="var(--b)" />
				<path
					d="M8 8.2h8l-8 7.6h8"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.4}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "gpu-z",
		names: ["gpu-z", "gpuz"],
		exe: ["gpuz"],
		petals: "clover",
		colors: ["#ffd060", "#d88e00"],
		ink: "#4a3500",
		symbol: (
			<>
				<rect x="2.8" y="7" width="18.4" height="10" rx="2" fill="var(--a)" />
				<circle cx="8" cy="12" r="2.6" fill="var(--b)" />
				<circle cx="15.8" cy="12" r="2.6" fill="var(--b)" />
			</>
		)
	},
	{
		id: "hwmonitor",
		names: ["hwmonitor", "hw monitor"],
		exe: ["hwmonitor"],
		petals: "seven",
		colors: ["#58c9b5", "#1f7a6a"],
		symbol: (
			<>
				<path
					d="M9.8 14V5.2a2.2 2.2 0 0 1 4.4 0V14"
					fill="none"
					stroke="var(--a)"
					strokeWidth={1.8}
				/>
				<rect x="11.2" y="8" width="1.6" height="7" fill="var(--a)" />
				<circle cx="12" cy="16.6" r="2.6" fill="var(--a)" />
			</>
		)
	},
	{
		id: "crystaldiskinfo",
		names: ["crystaldiskinfo", "crystal disk info"],
		exe: ["diskinfo64", "crystaldiskinfo"],
		petals: "eight",
		colors: ["#66d3e0", "#1c7f8c"],
		symbol: (
			<>
				<rect x="4" y="3.5" width="16" height="17" rx="2.5" fill="var(--a)" />
				<circle cx="12" cy="11" r="4" fill="var(--b)" />
				<rect x="7.5" y="17" width="9" height="1.6" rx="0.8" fill="var(--b)" />
			</>
		)
	},
	{
		id: "crystaldiskmark",
		names: ["crystaldiskmark", "crystal disk mark"],
		exe: ["diskmark64", "crystaldiskmark"],
		petals: "five",
		colors: ["#ffd27a", "#e08a10"],
		ink: "#4a2d00",
		symbol: (
			<>
				<path
					d="M4.5 16a7.5 7.5 0 1 1 15 0"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.4}
					strokeLinecap="round"
				/>
				<path d="M12 14.2 16 9.2" stroke="var(--a)" strokeWidth={2.4} strokeLinecap="round" />
				<circle cx="12" cy="14.2" r="1.9" fill="var(--a)" />
			</>
		)
	},
	{
		id: "aida64",
		names: ["aida64", "aida 64"],
		exe: ["aida64"],
		petals: "seven",
		colors: ["#ff8c42", "#d6501a"],
		symbol: (
			<path
				d="M12 4 19 20h-3.3l-1.4-3.6H9.7L8.3 20H5zm0 5.2-1.7 4.6h3.4z"
				fill="var(--a)"
				fillRule="evenodd"
			/>
		)
	},
	{
		id: "cinebench",
		names: ["cinebench"],
		exe: ["cinebench"],
		petals: "eight",
		colors: ["#6ea8d9", "#2f5f8f"],
		symbol: (
			<>
				<path
					d="M11.300 2.900V11.300H2.900A9.100 9.100 0 0 1 11.300 2.900ZM12.700 2.900A9.100 9.100 0 0 1 21.100 11.300H12.700ZM2.900 12.700H11.300V21.100A9.100 9.100 0 0 1 2.900 12.700Z"
					fill="var(--a)"
				/>
				<rect x="12.7" y="12.7" width="3.2" height="3.2" rx="0.7" fill="var(--b)" />
				<rect x="17" y="12.7" width="3.2" height="3.2" rx="0.7" fill="var(--b)" />
				<rect x="12.7" y="17" width="3.2" height="3.2" rx="0.7" fill="var(--b)" />
			</>
		)
	},
	{
		id: "furmark",
		names: ["furmark", "fur mark"],
		exe: ["furmark"],
		petals: "six",
		colors: ["#ff8a5c", "#d03d1c"],
		symbol: (
			<>
				<circle cx="12" cy="12" r="5.4" fill="var(--a)" />
				<path
					d="M18.5 12h3M16.6 16.6l2.1 2.1M12 18.5v3M7.4 16.6l-2.1 2.1M5.5 12h-3M7.4 7.4 5.3 5.3M12 5.5v-3M16.6 7.4l2.1-2.1"
					stroke="var(--a)"
					strokeWidth={2}
					strokeLinecap="round"
				/>
			</>
		)
	},
	{
		id: "ghub",
		names: ["logitech g hub", "ghub"],
		exe: ["lghub", "lghub_agent"],
		petals: "clover",
		colors: ["#8d95a5", "#2a2e37"],
		symbol: (
			<>
				<path d="M12 3A9 9 0 0 0 12 21V16.900A4.900 4.900 0 0 1 12 7.100Z" fill="var(--a)" />
				<path
					d="M12.9 10.45A0.35 0.35 0 0 1 13.25 10.1L20.55 10.1A0.35 0.35 0 0 1 20.9 10.45L20.9 17.85A0.35 0.35 0 0 1 20.55 18.2L17.15 18.2A0.35 0.35 0 0 1 16.8 17.85L16.8 14.35A0.35 0.35 0 0 0 16.45 14L13.25 14A0.35 0.35 0 0 1 12.9 13.65Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "logi-options",
		names: ["logi options", "logi options+", "logitech options"],
		exe: ["logioptionsplus", "logioptions"],
		petals: "eight",
		colors: ["#49d4e4", "#0e8aa0"],
		symbol: (
			<>
				<rect
					x="7"
					y="3.5"
					width="10"
					height="17"
					rx="5"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2}
				/>
				<path d="M12 3.5v6M7 9.5h10" stroke="var(--a)" strokeWidth={1.8} strokeLinecap="round" />
				<circle cx="12" cy="6.4" r="1" fill="var(--b)" />
			</>
		)
	},
	{
		id: "lan-mouse",
		names: ["lan mouse"],
		exe: ["lan-mouse", "lan-mousew"],
		petals: "six",
		colors: ["#8d97ab", "#2c3347"],
		symbol: (
			<>
				<path
					d="M19.900 17.200C23 13.600 22 5.700 16.600 4.500H14.800"
					fill="none"
					stroke="var(--b)"
					strokeWidth={1.7}
					strokeLinecap="round"
				/>
				<rect x="11.200" y="2.500" width="4" height="4" rx="1.300" fill="var(--b)" />
				<circle cx="13" cy="10.200" r="2.500" fill="var(--b)" />
				<path
					fillRule="evenodd"
					d="M2.300 17.500C3.900 14.700 6.300 12.900 9 12.200C11 11 13 10.500 14.800 10.500C18.300 10.500 20.600 13 20.600 16.400C20.600 18.400 19.400 19.600 17.600 19.600H4C2.400 19.600 1.600 18.700 2.300 17.500ZM5.200 16.100a1 1 0 1 0 2 0a1 1 0 1 0 -2 0Z"
					fill="var(--a)"
				/>
				<circle cx="9.300" cy="10.900" r="2.900" fill="var(--a)" />
				<circle cx="9.300" cy="10.900" r="1.300" fill="var(--b)" />
			</>
		)
	},
	{
		id: "power-automate",
		names: ["power automate"],
		exe: ["pad.console.host"],
		petals: "clover",
		colors: ["#63b1ff", "#2240c4"],
		symbol: (
			<>
				<path d="M12.700 5.200H15.600L21.200 12L15.600 18.800H12.700L18.300 12Z" fill="var(--b)" />
				<path
					d="M3.400 6.300C2.900 5.700 3.300 5.200 4 5.200H11.300L16.900 12L11.300 18.800H4C3.300 18.800 2.900 18.300 3.400 17.700L8.100 12Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "razer-synapse",
		names: ["razer synapse", "synapse"],
		exe: ["razer synapse 3", "rzsdkserver"],
		petals: "six",
		colors: ["#5fd44c", "#1f7a18"],
		symbol: (
			<path
				d="M4 6l8 4.5 8-4.5M4 11l8 4.5 8-4.5M4 16l8 4.5 8-4.5"
				fill="none"
				stroke="var(--a)"
				strokeWidth={2.2}
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		)
	},
	{
		id: "corsair-icue",
		names: ["corsair icue", "icue"],
		exe: ["icue"],
		petals: "eight",
		colors: ["#ffe36b", "#e6b422"],
		ink: "#5a3d00",
		symbol: (
			<path
				d="M16.6 8.2A6 6 0 1 0 16.6 15.8"
				fill="none"
				stroke="var(--a)"
				strokeWidth={3}
				strokeLinecap="round"
			/>
		)
	},
	{
		id: "armoury",
		names: ["armoury crate", "armoury"],
		exe: ["armourycrate", "armourycrateservice"],
		petals: "seven",
		colors: ["#6fa6ff", "#2a5fd0"],
		symbol: (
			<>
				<path
					d="M10.51 2.79A0.5 0.5 0 0 1 11.2 3.25L11.2 6.37A0.5 0.5 0 0 1 10.89 6.83L7.21 8.37A0.5 0.5 0 0 0 6.9 8.83L6.9 12.11A0.5 0.5 0 0 0 7.03 12.44L11.07 16.86A0.5 0.5 0 0 1 11.2 17.19L11.2 20.49A0.5 0.5 0 0 1 10.35 20.85L3.15 13.65A0.5 0.5 0 0 1 3 13.29L3 6.23A0.5 0.5 0 0 1 3.31 5.77ZM12.8 3.25A0.5 0.5 0 0 1 13.49 2.79L20.69 5.77A0.5 0.5 0 0 1 21 6.23L21 13.29A0.5 0.5 0 0 1 20.85 13.65L13.65 20.85A0.5 0.5 0 0 1 12.8 20.49L12.8 17.19A0.5 0.5 0 0 1 12.93 16.86L16.97 12.44A0.5 0.5 0 0 0 17.1 12.11L17.1 8.83A0.5 0.5 0 0 0 16.79 8.37L13.11 6.83A0.5 0.5 0 0 1 12.8 6.37Z"
					fill="var(--a)"
				/>
				<path
					d="M11.7 8.69A0.35 0.35 0 0 1 12.3 8.69L15.13 13.36A0.35 0.35 0 0 1 14.69 13.86L12.14 12.76A0.35 0.35 0 0 0 11.86 12.76L9.31 13.86A0.35 0.35 0 0 1 8.87 13.36Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "steelseries",
		names: ["steelseries", "steelseries gg", "steelseries engine"],
		exe: ["steelseriesgg", "steelseriesengine"],
		petals: "eight",
		colors: ["#ff9548", "#d95a12"],
		symbol: (
			<path
				d="M16.5 7.5c0-2-2-3-4.5-3S7.5 5.5 7.5 8c0 5.5 9 3.5 9 8.5 0 2.4-2.1 3.5-4.6 3.5s-4.4-1.2-4.4-3.2"
				fill="none"
				stroke="var(--a)"
				strokeWidth={2.6}
				strokeLinecap="round"
			/>
		)
	},
	{
		id: "hyperx-ngenuity",
		names: ["hyperx ngenuity", "ngenuity"],
		exe: ["ngenuity"],
		petals: "six",
		colors: ["#f0484f", "#a90f1a"],
		symbol: (
			<path
				d="M6 6l12 12M18 6 6 18"
				fill="none"
				stroke="var(--a)"
				strokeWidth={2.8}
				strokeLinecap="round"
			/>
		)
	},
	{
		id: "msi-center",
		names: ["msi center", "msi center pro"],
		exe: ["msi center", "msicentral"],
		petals: "seven",
		colors: ["#ff6f96", "#a3123f"],
		symbol: (
			<path
				fillRule="evenodd"
				d="M12 2.600L18.900 5.100A1.700 1.700 0 0 1 20 6.700V11.300C20 16 16.900 19.700 12 21.500C7.100 19.700 4 16 4 11.300V6.700A1.700 1.700 0 0 1 5.100 5.100ZM7.15 14.2A0.25 0.25 0 0 1 6.9 13.95L6.9 8.55A0.25 0.25 0 0 1 7.15 8.3L8.99 8.3A0.25 0.25 0 0 1 9.17 8.38L11.81 11.39A0.25 0.25 0 0 0 12.19 11.39L14.83 8.38A0.25 0.25 0 0 1 15.01 8.3L16.85 8.3A0.25 0.25 0 0 1 17.1 8.55L17.1 13.95A0.25 0.25 0 0 1 16.85 14.2L15.15 14.2A0.25 0.25 0 0 1 14.9 13.95L14.9 12.45A0.25 0.25 0 0 0 14.46 12.28L12.19 14.8A0.25 0.25 0 0 1 11.81 14.8L9.54 12.28A0.25 0.25 0 0 0 9.1 12.45L9.1 13.95A0.25 0.25 0 0 1 8.85 14.2Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "realtek-audio",
		names: ["realtek audio", "realtek hd audio", "realtek"],
		exe: ["ravcpl64", "rtkngui64"],
		petals: "eight",
		colors: ["#6c8cf0", "#2f48b5"],
		symbol: (
			<>
				<path
					d="M6.900 15.300L3.700 16.200M7.200 17.300L4.500 19.700M17.100 15.300L20.300 16.200M16.800 17.300L19.500 19.700"
					fill="none"
					stroke="var(--b)"
					strokeWidth={1.9}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M9.900 10V7.800M14.100 10V7.800"
					fill="none"
					stroke="var(--a)"
					strokeWidth={1.7}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<circle cx="9.9" cy="7.1" r="1.35" fill="var(--a)" />
				<circle cx="14.1" cy="7.1" r="1.35" fill="var(--a)" />
				<path
					d="M12 9.700C16.300 9.700 18.600 11.700 18.600 14.300C18.600 17.300 15.800 20 12 20S5.400 17.300 5.400 14.300C5.400 11.700 7.700 9.700 12 9.700Z"
					fill="var(--a)"
				/>
				<path
					d="M6.600 12.300C4.900 11.500 4.300 10.300 4.400 8.700M17.400 12.300C19.100 11.500 19.700 10.300 19.600 8.700"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M4.600 9.300A3.200 3.200 0 0 1 3.500 3.300L4.400 6L6.600 4A3.200 3.200 0 0 1 4.600 9.300ZM19.400 9.300A3.200 3.200 0 0 0 20.500 3.300L19.600 6L17.400 4A3.200 3.200 0 0 0 19.400 9.300Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "bitwarden",
		names: ["bitwarden"],
		exe: ["bitwarden"],
		petals: "clover",
		colors: ["#5b93ff", "#175ddc"],
		symbol: (
			<path
				d="M12 2.8l7.2 2.7v5.6c0 4.6-3.1 7.9-7.2 9.9-4.1-2-7.2-5.3-7.2-9.9V5.5zM12 6.1l4.4 1.7v3.5c0 2.9-1.9 5-4.4 6.3-2.5-1.3-4.4-3.4-4.4-6.3V7.8z"
				fill="var(--a)"
				fillRule="evenodd"
			/>
		)
	},
	{
		id: "1password",
		names: ["1password", "one password"],
		exe: ["1password"],
		petals: "six",
		colors: ["#4fb3ff", "#0a6ad4"],
		symbol: (
			<>
				<circle cx="12" cy="12" r="8" fill="none" stroke="var(--a)" strokeWidth={2.2} />
				<path
					d="M11 9.2 12.8 8v8"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.2}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "keepass",
		names: ["keepass", "keepassxc"],
		exe: ["keepass", "keepassxc"],
		petals: "five",
		colors: ["#8fd05c", "#3b8a2a"],
		symbol: (
			<>
				<circle cx="8" cy="12" r="3.8" fill="none" stroke="var(--a)" strokeWidth={2.4} />
				<path d="M11.8 12H20" stroke="var(--a)" strokeWidth={2.4} strokeLinecap="round" />
				<path
					d="M16.4 12v3M19.6 12v2.2"
					stroke="var(--a)"
					strokeWidth={2.2}
					strokeLinecap="round"
				/>
			</>
		)
	},
	{
		id: "lastpass",
		names: ["lastpass"],
		exe: ["lastpass"],
		petals: "seven",
		colors: ["#ff5a52", "#b3201a"],
		symbol: (
			<>
				<circle cx="6" cy="12" r="2.2" fill="var(--a)" />
				<circle cx="12" cy="12" r="2.2" fill="var(--a)" />
				<circle cx="18" cy="12" r="2.2" fill="var(--a)" />
			</>
		)
	},
	{
		id: "authy",
		names: ["authy"],
		exe: ["authy"],
		petals: "eight",
		colors: ["#ff7b7b", "#d82a35"],
		symbol: (
			<>
				<circle cx="12" cy="12" r="7.5" fill="none" stroke="var(--b)" strokeWidth={2.2} />
				<path
					d="M12 4.5A7.5 7.5 0 0 1 19.5 12"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.6}
					strokeLinecap="round"
				/>
				<circle cx="12" cy="12" r="1.8" fill="var(--a)" />
			</>
		)
	},
	{
		id: "malwarebytes",
		names: ["malwarebytes"],
		exe: ["mbam", "malwarebytes"],
		petals: "clover",
		colors: ["#3a5ce8", "#1f2fa0"],
		symbol: (
			<path
				d="M4.5 17.5V7.5L9 13l3-4.5 3 4.5 4.5-5.5v10"
				fill="none"
				stroke="var(--a)"
				strokeWidth={2.4}
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		)
	},
	{
		id: "avast",
		names: ["avast", "avast antivirus"],
		exe: ["avastui", "avast"],
		petals: "six",
		colors: ["#ffa84a", "#e25b0a"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M10.800 6.300C12.400 6.300 13.800 6.900 14.900 7.900V7.700A1.300 1.300 0 0 1 16.200 6.400H18.100A1.300 1.300 0 0 1 19.400 7.700V18A1.300 1.300 0 0 1 18.100 19.300H16.200A1.300 1.300 0 0 1 14.900 18V17.800C13.800 18.800 12.400 19.400 10.800 19.400A6.550 6.550 0 0 1 10.800 6.300ZM8.8 12.85a2.7 2.7 0 1 0 5.4 0a2.7 2.7 0 1 0 -5.4 0Z"
					fill="var(--a)"
				/>
				<circle cx="6" cy="5" r="1.9" fill="var(--b)" />
			</>
		)
	},
	{
		id: "avg",
		names: ["avg antivirus", "=avg"],
		exe: ["avgui", "avg"],
		petals: "eight",
		colors: ["#79b6f5", "#2a6bc2"],
		symbol: (
			<>
				<circle cx="12" cy="12" r="8" fill="none" stroke="var(--a)" strokeWidth={2} />
				<path
					d="M8 12.3l2.7 2.6L16 9.6"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.6}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "kaspersky",
		names: ["kaspersky", "kaspersky free"],
		exe: ["avp", "kaspersky"],
		petals: "eight",
		colors: ["#2ec9ae", "#00776a"],
		symbol: (
			<path
				d="M7 4.5v15M7 12.3l8.5-7.8M11 12.6l7.2 7.4"
				fill="none"
				stroke="var(--a)"
				strokeWidth={2.6}
				strokeLinecap="round"
			/>
		)
	},
	{
		id: "eset",
		names: ["eset", "eset nod32"],
		exe: ["ekrn", "egui"],
		petals: "daisy",
		colors: ["#66d18a", "#1f8a4a"],
		symbol: (
			<path
				d="M6.5 12.5h11a5.2 5.2 0 1 0-1.5 3.7"
				fill="none"
				stroke="var(--a)"
				strokeWidth={2.6}
				strokeLinecap="round"
			/>
		)
	},
	{
		id: "bitdefender",
		names: ["bitdefender"],
		exe: ["bdagent", "bitdefender"],
		petals: "seven",
		colors: ["#ff6a55", "#b82a18"],
		symbol: (
			<path
				d="M7 4.5h6c2.6 0 4.3 1.3 4.3 3.4 0 1.2-.6 2-1.5 2.5 1.2.5 2 1.5 2 2.9 0 2.4-1.8 3.7-4.6 3.7H7zM9.7 7v3h2.3c1 0 1.6-.5 1.6-1.5S13 7 12 7zM9.7 13v3.3h2.7c1.1 0 1.7-.6 1.7-1.7 0-1-.6-1.6-1.7-1.6z"
				fill="var(--a)"
				fillRule="evenodd"
			/>
		)
	},
	{
		id: "norton",
		names: ["norton", "norton 360"],
		exe: ["nortonsecurity", "norton"],
		petals: "eight",
		colors: ["#ffe066", "#e6a500"],
		ink: "#3d2a00",
		symbol: (
			<>
				<circle cx="12" cy="12" r="8.2" fill="none" stroke="var(--a)" strokeWidth={1.8} />
				<path
					d="M8 12.5l2.8 2.8L16.3 9.5"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.8}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "ccleaner",
		names: ["ccleaner"],
		exe: ["ccleaner", "ccleaner64"],
		petals: "clover",
		colors: ["#5fd1d6", "#1a8fa0"],
		symbol: (
			<>
				<path d="M13 11.5 19 5.5" stroke="var(--a)" strokeWidth={2.4} strokeLinecap="round" />
				<path
					d="M7 14.5l5.5-2 2.5 2.5-2.7 4.5c-1.2 1.4-3.6 2.6-5.6 2.3z"
					fill="var(--a)"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "revo-uninstaller",
		names: ["revo uninstaller", "revo"],
		exe: ["revouninstaller"],
		petals: "clover",
		colors: ["#ffb36b", "#d9661f"],
		symbol: (
			<>
				<path d="M4.5 7h15" stroke="var(--a)" strokeWidth={2.2} strokeLinecap="round" />
				<path
					d="M9.5 7V5h5v2"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2}
					strokeLinejoin="round"
				/>
				<path
					d="M6.5 7l1 12.5h9l1-12.5"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2}
					strokeLinejoin="round"
				/>
				<path d="M10 10.5v6M14 10.5v6" stroke="var(--b)" strokeWidth={1.8} strokeLinecap="round" />
			</>
		)
	},
	{
		id: "bulk-crap-uninstaller",
		names: ["bulk crap uninstaller", "bcuninstaller"],
		exe: ["bcuninstaller"],
		petals: "eight",
		colors: ["#f5d870", "#c9a025"],
		ink: "#4a3500",
		symbol: (
			<>
				<rect x="3" y="3" width="8" height="8" rx="2.1" fill="var(--a)" />
				<rect x="13" y="3" width="8" height="8" rx="2.1" fill="var(--b)" />
				<rect x="3" y="13" width="8" height="8" rx="2.1" fill="var(--b)" />
				<path
					d="M14.600 14.600L19.700 19.700M19.700 14.600L14.600 19.700"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.9}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "nordvpn",
		names: ["nordvpn"],
		exe: ["nordvpn", "nordvpn-service"],
		petals: "eight",
		colors: ["#6a9cff", "#2448b8"],
		symbol: (
			<>
				<path
					d="M12 3.5 20 19H4z"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.2}
					strokeLinejoin="round"
				/>
				<circle cx="12" cy="14.5" r="2" fill="var(--a)" />
			</>
		)
	},
	{
		id: "protonvpn",
		names: ["proton vpn", "protonvpn"],
		exe: ["protonvpn"],
		petals: "six",
		colors: ["#a58bff", "#5b3dd6"],
		symbol: (
			<path
				d="M12 3l7 2.8v5.4c0 4.4-3 7.5-7 9.8-4-2.3-7-5.4-7-9.8V5.8zM12 9.4a1.6 1.6 0 0 0-.8 3v2.4h1.6v-2.4a1.6 1.6 0 0 0-.8-3z"
				fill="var(--a)"
				fillRule="evenodd"
				strokeLinejoin="round"
			/>
		)
	},
	{
		id: "expressvpn",
		names: ["expressvpn", "express vpn"],
		exe: ["expressvpnd", "expressvpn"],
		petals: "seven",
		colors: ["#f0474f", "#a3121d"],
		symbol: (
			<path
				d="M6.39 4.71A0.55 0.55 0 0 1 6.92 4.3L20.07 4.3A0.55 0.55 0 0 1 20.6 5L19.81 7.8A0.55 0.55 0 0 1 19.28 8.2L9.92 8.2A0.55 0.55 0 0 0 9.39 8.6L9.19 9.3A0.55 0.55 0 0 0 9.72 10L16.67 10A0.55 0.55 0 0 1 17.2 10.7L16.41 13.5A0.55 0.55 0 0 1 15.88 13.9L8.32 13.9A0.55 0.55 0 0 0 7.79 14.31L7.58 15.11A0.55 0.55 0 0 0 8.11 15.8L16.87 15.8A0.55 0.55 0 0 1 17.4 16.5L16.61 19.3A0.55 0.55 0 0 1 16.08 19.7L3.02 19.7A0.55 0.55 0 0 1 2.49 19.01Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "cloudflare-warp",
		names: ["cloudflare warp"],
		exe: ["warp-svc", "cloudflare warp"],
		petals: "clover",
		colors: ["#f9a04a", "#d2600c"],
		symbol: (
			<path
				d="M7.2 17.5h9.6a3.9 3.9 0 0 0 .4-7.8 5.2 5.2 0 0 0-9.8-1.3A3.4 3.4 0 0 0 7.2 17.5z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "tailscale",
		names: ["tailscale"],
		exe: ["tailscale", "tailscaled"],
		petals: "six",
		colors: ["#8d95a5", "#2a2e37"],
		symbol: (
			<>
				<circle cx="6" cy="6" r="2.3" fill="var(--b)" />
				<circle cx="12" cy="6" r="2.3" fill="var(--b)" />
				<circle cx="18" cy="6" r="2.3" fill="var(--b)" />
				<circle cx="6" cy="18" r="2.3" fill="var(--b)" />
				<circle cx="18" cy="18" r="2.3" fill="var(--b)" />
				<circle cx="6" cy="12" r="2.3" fill="var(--a)" />
				<circle cx="12" cy="12" r="2.3" fill="var(--a)" />
				<circle cx="18" cy="12" r="2.3" fill="var(--a)" />
				<circle cx="12" cy="18" r="2.3" fill="var(--a)" />
			</>
		)
	},
	{
		id: "wireguard",
		names: ["wireguard"],
		exe: ["wireguard"],
		petals: "eight",
		colors: ["#8fb2d6", "#3b6790"],
		symbol: (
			<>
				<path
					d="M3.5 9c2.2-2 4.3-2 6.5 0s4.3 2 6.5 0 2.8-1.6 4-.8"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.4}
					strokeLinecap="round"
				/>
				<path
					d="M3.5 15c2.2-2 4.3-2 6.5 0s4.3 2 6.5 0"
					fill="none"
					stroke="var(--b)"
					strokeWidth={2.4}
					strokeLinecap="round"
				/>
			</>
		)
	},
	{
		id: "openvpn",
		names: ["openvpn", "openvpn connect"],
		exe: ["openvpn", "openvpn-gui", "openvpnconnect"],
		petals: "seven",
		colors: ["#ffa84a", "#c9560f"],
		symbol: (
			<>
				<path
					d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.2}
					strokeLinecap="round"
				/>
				<rect x="6" y="11" width="12" height="9" rx="2" fill="var(--a)" />
				<circle cx="12" cy="15.5" r="1.3" fill="var(--b)" />
			</>
		)
	},
	{
		id: "droidcam",
		names: ["droidcam"],
		exe: ["droidcam", "droidcamcli"],
		petals: "daisy",
		colors: ["#ffd57a", "#e0a020"],
		ink: "#4a3000",
		symbol: (
			<>
				<rect
					x="7"
					y="3"
					width="10"
					height="18"
					rx="2.5"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2}
				/>
				<circle cx="12" cy="15" r="2.4" fill="none" stroke="var(--a)" strokeWidth={1.8} />
				<circle cx="12" cy="7.2" r="0.9" fill="var(--a)" />
			</>
		)
	},
	{
		id: "iriun",
		names: ["iriun", "iriun webcam"],
		exe: ["iriunwebcam", "iriun"],
		petals: "eight",
		colors: ["#ff7fb0", "#c8406f"],
		symbol: (
			<>
				<circle cx="12" cy="10.5" r="5" fill="none" stroke="var(--a)" strokeWidth={2.2} />
				<circle cx="12" cy="10.5" r="2" fill="var(--a)" />
				<path d="M9 20h6M12 15.5V20" stroke="var(--a)" strokeWidth={2.2} strokeLinecap="round" />
			</>
		)
	},
	{
		id: "epson",
		names: ["epson scan", "epson"],
		exe: ["epsonscan2", "epsonscan"],
		petals: "clover",
		colors: ["#3fa8ea", "#0d62a8"],
		symbol: (
			<>
				<path
					d="M12 2.300C13.500 4.200 14.400 5.300 14.400 6.700A2.400 2.400 0 0 1 9.600 6.700C9.600 5.300 10.500 4.200 12 2.300Z"
					fill="var(--a)"
				/>
				<path
					fillRule="evenodd"
					d="M4.900 8.300H7.900A4.300 4.300 0 0 0 16.100 8.300H19.100A2.300 2.300 0 0 1 21.400 10.600V15.300A2 2 0 0 1 19.400 17.300H18.900V14.700A1.500 1.500 0 0 0 17.400 13.200H6.600A1.500 1.500 0 0 0 5.100 14.700V17.300H4.600A2 2 0 0 1 2.600 15.300V10.600A2.300 2.300 0 0 1 4.900 8.300Z"
					fill="var(--a)"
				/>
				<rect x="6.5" y="14.6" width="11" height="6.8" rx="1.1" fill="var(--a)" />
				<path
					d="M9 17.100H15M9 19.200H12.700"
					fill="none"
					stroke="var(--b)"
					strokeWidth={1.3}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "hp-smart",
		names: ["hp smart"],
		exe: ["hpsmart"],
		petals: "eight",
		colors: ["#3ac0ff", "#0a7fd0"],
		symbol: (
			<>
				<rect x="7" y="3.8" width="10" height="5" rx="0.8" fill="var(--b)" />
				<rect x="3.5" y="9" width="17" height="7" rx="2" fill="var(--a)" />
				<rect x="7" y="14.8" width="10" height="5.4" rx="0.8" fill="var(--b)" />
			</>
		)
	},
	{
		id: "canon",
		names: ["canon", "canon ij"],
		exe: ["canon"],
		petals: "five",
		colors: ["#ff5252", "#b81f1f"],
		symbol: (
			<path
				d="M12.500 3C15.500 3 18.100 4.200 19.800 6.200C20.200 6.600 20.100 7.200 19.700 7.600L16.900 10.400C16.300 11 15.400 10.600 15.300 9.800C15.100 7.200 14.200 5.200 12.600 5.200C10.600 5.200 9.300 8 9.300 12S10.700 18.700 13.200 18.700C15.500 18.700 17.300 17.500 18.700 15.600C19.200 14.900 20.300 15.500 20 16.300C18.700 19.200 15.900 21 12.500 21C7.300 21 3.300 17 3.300 12S7.300 3 12.500 3Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "sharex",
		names: ["sharex"],
		exe: ["sharex"],
		petals: "seven",
		colors: ["#5fc0ff", "#1f66c4"],
		symbol: (
			<>
				<path
					d="M4.5 8V4.5H8M16 4.5h3.5V8M19.5 16v3.5H16M8 19.5H4.5V16"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.4}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<rect x="8" y="8" width="8" height="8" rx="1.5" fill="var(--b)" />
			</>
		)
	},
	{
		id: "greenshot",
		names: ["greenshot"],
		exe: ["greenshot"],
		petals: "eight",
		colors: ["#5fcf5a", "#22882a"],
		symbol: (
			<>
				<rect
					x="3.5"
					y="4.5"
					width="17"
					height="15"
					rx="2.5"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2}
				/>
				<circle cx="12" cy="12" r="3.4" fill="var(--b)" />
			</>
		)
	},
	{
		id: "lightshot",
		names: ["lightshot", "light shot"],
		exe: ["lightshot"],
		petals: "eight",
		colors: ["#ffd45c", "#e0961a"],
		ink: "#4a2e00",
		symbol: (
			<>
				<path
					d="M12 3.5a6 6 0 0 0-3.6 10.8c.6.5.9 1.2.9 2V17h5.4v-.7c0-.8.3-1.5.9-2A6 6 0 0 0 12 3.5z"
					fill="var(--a)"
				/>
				<path d="M9.8 19.6h4.4" stroke="var(--a)" strokeWidth={2} strokeLinecap="round" />
			</>
		)
	},
	{
		id: "flameshot",
		names: ["flameshot"],
		exe: ["flameshot"],
		petals: "clover",
		colors: ["#ffb36a", "#e4501c"],
		symbol: (
			<path
				d="M12 3.5c.5 3.2 4.8 5 4.8 9.6A4.8 4.8 0 0 1 7.2 13c0-2.2 1.2-3.3 2-4.3.2 1.4.6 2.2 1.4 2.8C10.4 8.6 11.2 5.8 12 3.5z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "screentogif",
		names: ["screentogif"],
		exe: ["screentogif"],
		petals: "five",
		colors: ["#48d6ff", "#0b8fc2"],
		symbol: (
			<>
				<rect
					x="4.5"
					y="4.5"
					width="15"
					height="15"
					rx="3.5"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2}
				/>
				<circle cx="12" cy="12" r="3.2" fill="var(--a)" />
			</>
		)
	},
	{
		id: "rufus",
		names: ["rufus"],
		exe: ["rufus"],
		petals: "eight",
		colors: ["#7db7f0", "#3a6fb8"],
		symbol: (
			<>
				<path d="M9 3.5h6v8H9z" fill="var(--b)" />
				<path d="M7 11.5h10v4.5a2.5 2.5 0 0 1-2.5 2.5h-5A2.5 2.5 0 0 1 7 16z" fill="var(--a)" />
			</>
		)
	},
	{
		id: "ventoy",
		names: ["ventoy"],
		exe: ["ventoy", "ventoygui"],
		petals: "six",
		colors: ["#5fd0ff", "#1c7fd8"],
		symbol: (
			<>
				<ellipse cx="12" cy="6.4" rx="7.5" ry="2.5" fill="var(--a)" />
				<path d="M4.5 6.4v11c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5v-11z" fill="var(--b)" />
				<path
					d="M4.5 12c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5"
					fill="none"
					stroke="var(--a)"
					strokeWidth={1.6}
				/>
			</>
		)
	},
	{
		id: "balena-etcher",
		names: ["balena etcher", "etcher"],
		exe: ["balena-etcher", "etcher"],
		petals: "seven",
		colors: ["#3ddbd0", "#0f8f98"],
		symbol: (
			<path
				d="M5 6.5l7 5 7-5M5 12.5l7 5 7-5"
				fill="none"
				stroke="var(--a)"
				strokeWidth={2.6}
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		)
	},
	{
		id: "treesize",
		names: ["treesize", "treesize free"],
		exe: ["treesizefree", "treesize"],
		petals: "six",
		colors: ["#5cc45a", "#1f7d2a"],
		symbol: (
			<>
				<rect x="9" y="3.5" width="6" height="4" rx="1" fill="var(--a)" />
				<path
					d="M12 7.5v4M6 11.5h12M6 11.5v3.5M18 11.5v3.5"
					stroke="var(--a)"
					strokeWidth={2}
					strokeLinecap="round"
				/>
				<rect x="3.5" y="15" width="5" height="4.5" rx="1" fill="var(--b)" />
				<rect x="15.5" y="15" width="5" height="4.5" rx="1" fill="var(--b)" />
			</>
		)
	},
	{
		id: "windirstat",
		names: ["windirstat"],
		exe: ["windirstat"],
		petals: "daisy",
		colors: ["#5aa6ee", "#1d5aa8"],
		symbol: (
			<>
				<rect x="3.5" y="3.5" width="10" height="10" rx="1.5" fill="var(--a)" />
				<rect x="15" y="3.5" width="5.5" height="4.5" rx="1.5" fill="var(--b)" />
				<rect x="15" y="10" width="5.5" height="10" rx="1.5" fill="var(--a)" />
				<rect x="3.5" y="15.5" width="9.5" height="5" rx="1.5" fill="var(--b)" />
			</>
		)
	},
	{
		id: "wiztree",
		names: ["wiztree"],
		exe: ["wiztree", "wiztree64"],
		petals: "seven",
		colors: ["#b5e56e", "#3b9440"],
		symbol: (
			<>
				<path d="M9.700 18H12.300V21.400H9.700Z" fill="var(--b)" />
				<path
					d="M10.57 3.25A0.55 0.55 0 0 1 11.43 3.25L15.11 7.95A0.46 0.46 0 0 1 14.75 8.7L14.75 8.7A0.46 0.46 0 0 0 14.39 9.44L16.98 12.72A0.48 0.48 0 0 1 16.6 13.5L16.6 13.5A0.5 0.5 0 0 0 16.2 14.3L18.75 17.72A0.55 0.55 0 0 1 18.3 18.6L3.7 18.6A0.55 0.55 0 0 1 3.25 17.72L5.8 14.3A0.5 0.5 0 0 0 5.4 13.5L5.4 13.5A0.48 0.48 0 0 1 5.02 12.72L7.61 9.44A0.46 0.46 0 0 0 7.25 8.7L7.25 8.7A0.46 0.46 0 0 1 6.89 7.95Z"
					fill="var(--a)"
				/>
				<path
					d="M19 2.4C19.69 4.59 20.11 5.01 22.3 5.7C20.11 6.39 19.69 6.81 19 9C18.31 6.81 17.89 6.39 15.7 5.7C17.89 5.01 18.31 4.59 19 2.4Z"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "fluxapp",
		names: ["f.lux", "fluxapp", "=flux"],
		exe: ["flux", "fluxapp"],
		petals: "sun",
		colors: ["#ffc27a", "#e9781f"],
		ink: "#4a2a00",
		symbol: <path d="M15 4.5a8 8 0 1 0 4.5 13.2A7 7 0 0 1 15 4.5z" fill="var(--a)" />
	},
	{
		id: "twinkle-tray",
		names: ["twinkle tray"],
		exe: ["twinkletray"],
		petals: "eight",
		colors: ["#ffe07a", "#e9a20a"],
		ink: "#4a3000",
		symbol: (
			<>
				<circle cx="12" cy="12" r="4" fill="var(--a)" />
				<path
					d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"
					stroke="var(--a)"
					strokeWidth={2}
					strokeLinecap="round"
				/>
			</>
		)
	},
	{
		id: "eartrumpet",
		names: ["eartrumpet", "ear trumpet"],
		exe: ["eartrumpet"],
		petals: "clover",
		colors: ["#5fcf86", "#1d7a46"],
		symbol: (
			<>
				<path
					d="M4.300 9.500H5.900C9.100 9.500 11.300 7.700 12.500 4.500C12.900 3.500 14.400 3.800 14.400 4.900V19.100C14.400 20.200 12.900 20.500 12.500 19.500C11.300 16.300 9.100 14.500 5.900 14.500H4.300A1.800 1.800 0 0 1 2.500 12.700V11.300A1.800 1.800 0 0 1 4.300 9.500Z"
					fill="var(--a)"
				/>
				<path
					d="M17 9.100A4.600 4.600 0 0 1 17 14.900M19 6.300A8.400 8.400 0 0 1 19 17.700"
					fill="none"
					stroke="var(--b)"
					strokeWidth={2}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "flow-launcher",
		names: ["flow launcher"],
		exe: ["flow.launcher"],
		petals: "eight",
		colors: ["#5fd3ff", "#0f7fc8"],
		symbol: (
			<path
				d="M8 19V5h10M8 12h7"
				fill="none"
				stroke="var(--a)"
				strokeWidth={2.6}
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		)
	},
	{
		id: "raycast",
		names: ["raycast"],
		exe: ["raycast"],
		petals: "clover",
		colors: ["#ff8a6b", "#e8452e"],
		symbol: (
			<path
				d="M8 19V5h5.2a3.6 3.6 0 0 1 0 7.2H8M13 12.2l4.5 6.8"
				fill="none"
				stroke="var(--a)"
				strokeWidth={2.6}
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		)
	},
	{
		id: "wox",
		names: ["wox launcher", "=wox"],
		exe: ["wox"],
		petals: "six",
		colors: ["#7bc4ff", "#2d74d6"],
		symbol: (
			<>
				<path
					d="M4.300 6.800L7.900 17.300L11.600 8.200"
					fill="none"
					stroke="var(--a)"
					strokeWidth={3.5}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M12.400 6.800L16 17.300L19.700 6.800"
					fill="none"
					stroke="var(--b)"
					strokeWidth={3.5}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "files",
		names: ["files app", "=files"],
		exe: ["files"],
		petals: "clover",
		colors: ["#ffb85e", "#e07d1c"],
		ink: "#4a2a00",
		symbol: (
			<>
				<rect x="7.5" y="4" width="12" height="15" rx="2" fill="var(--b)" />
				<rect x="4.5" y="6.5" width="12" height="14" rx="2" fill="var(--a)" />
			</>
		)
	},
	{
		id: "total-commander",
		names: ["total commander"],
		exe: ["totalcmd", "totalcmd64"],
		petals: "five",
		colors: ["#ff7a4d", "#c73a14"],
		symbol: (
			<>
				<rect x="3.5" y="4.5" width="7.5" height="15" rx="1.8" fill="var(--a)" />
				<rect x="13" y="4.5" width="7.5" height="15" rx="1.8" fill="var(--b)" />
			</>
		)
	},
	{
		id: "directory-opus",
		names: ["directory opus", "dopus"],
		exe: ["dopus"],
		petals: "eight",
		colors: ["#5aa2f0", "#1f5cb5"],
		symbol: (
			<>
				<path
					d="M3.5 7a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"
					fill="var(--a)"
				/>
				<path d="M3.5 11h17" stroke="var(--b)" strokeWidth={1.6} />
			</>
		)
	},
	{
		id: "localsend",
		names: ["localsend"],
		exe: ["localsend", "localsend_app"],
		petals: "clover",
		colors: ["#5bd3ff", "#1f7fe0"],
		symbol: (
			<path
				d="M4 11.5 20.5 4.5 17 19.5 12.5 16l-2 2.5v-4l7-6.5-8.5 5.5z"
				fill="var(--a)"
				strokeLinejoin="round"
			/>
		)
	},
	{
		id: "syncthing",
		names: ["syncthing"],
		exe: ["syncthing"],
		petals: "six",
		colors: ["#4fe0b2", "#0c8a74"],
		symbol: (
			<>
				<path
					d="M19 9.2A7.5 7.5 0 0 0 6 7.2M6.2 3.8v3.6h3.6"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.3}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M5 14.8a7.5 7.5 0 0 0 13 1.9M17.8 20.2v-3.6h-3.6"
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
		id: "translucenttb",
		names: ["translucenttb", "translucent tb"],
		exe: ["translucenttb"],
		petals: "six",
		colors: ["#c9a6ff", "#6f45d1"],
		symbol: (
			<>
				<rect x="3" y="5" width="18" height="6" rx="2.2" fill="var(--b)" />
				<rect x="3" y="14" width="18" height="5.5" rx="2.5" fill="var(--a)" />
			</>
		)
	},
	{
		id: "start11",
		names: ["start11", "stardock start11"],
		exe: ["start11", "start11ctrl"],
		petals: "seven",
		colors: ["#5aa7ff", "#2060c4"],
		symbol: (
			<>
				<circle cx="12" cy="12" r="8" fill="none" stroke="var(--a)" strokeWidth={2} />
				<rect x="8" y="8" width="3" height="3" rx="0.6" fill="var(--a)" />
				<rect x="13" y="8" width="3" height="3" rx="0.6" fill="var(--a)" />
				<rect x="8" y="13" width="3" height="3" rx="0.6" fill="var(--a)" />
				<rect x="13" y="13" width="3" height="3" rx="0.6" fill="var(--a)" />
			</>
		)
	},
	{
		id: "stardock-fences",
		names: ["stardock fences", "fences"],
		exe: ["fences"],
		petals: "clover",
		colors: ["#78d4ff", "#2a9cd0"],
		symbol: (
			<>
				<rect x="4" y="5" width="2.6" height="14" rx="1" fill="var(--a)" />
				<rect x="10.7" y="5" width="2.6" height="14" rx="1" fill="var(--a)" />
				<rect x="17.4" y="5" width="2.6" height="14" rx="1" fill="var(--a)" />
				<rect x="3" y="8" width="18" height="2" rx="1" fill="var(--b)" />
				<rect x="3" y="14" width="18" height="2" rx="1" fill="var(--b)" />
			</>
		)
	},
	{
		id: "deepl",
		names: ["deepl", "deepl translator"],
		exe: ["deepl"],
		petals: "eight",
		colors: ["#7fd6ff", "#1c6fb8"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M10.800 2.600A2.600 2.600 0 0 1 13.200 2.600L19.300 5.900A2.600 2.600 0 0 1 20.700 8.200V14.900A2.600 2.600 0 0 1 19.300 17.200L15.100 19.500V21.200C15.100 21.700 14.500 22 14.100 21.700L4.700 17.200A2.600 2.600 0 0 1 3.300 14.900V8.200A2.600 2.600 0 0 1 4.700 5.900Z"
					fill="var(--a)"
				/>
				<path
					d="M9 7.800L15.300 11.600L9 15.400"
					fill="none"
					stroke="var(--b)"
					strokeWidth={1.5}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<circle cx="8.7" cy="7.7" r="1.75" fill="var(--b)" />
				<circle cx="15.5" cy="11.6" r="1.75" fill="var(--b)" />
				<circle cx="8.7" cy="15.5" r="1.75" fill="var(--b)" />
			</>
		)
	},
	{
		id: "google-earth",
		names: ["google earth", "google earth pro"],
		exe: ["googleearth", "googleearthpro"],
		petals: "daisy",
		colors: ["#5ab2ff", "#1a57c4"],
		symbol: (
			<>
				<circle cx="12" cy="12" r="8" fill="none" stroke="var(--a)" strokeWidth={2} />
				<ellipse cx="12" cy="12" rx="3.5" ry="8" fill="none" stroke="var(--a)" strokeWidth={1.6} />
				<path d="M4 12h16" stroke="var(--a)" strokeWidth={1.6} />
			</>
		)
	},
	{
		id: "vnc",
		names: ["vnc viewer", "vnc"],
		exe: ["vncviewer", "vncserver"],
		petals: "seven",
		colors: ["#4a9af0", "#1b5bb3"],
		symbol: (
			<>
				<circle cx="9" cy="12" r="5.5" fill="var(--a)" />
				<circle cx="15" cy="12" r="5" fill="var(--b)" />
			</>
		)
	},
	{
		id: "ditto",
		names: ["ditto clipboard", "=ditto"],
		exe: ["ditto"],
		petals: "six",
		colors: ["#4cc2ff", "#1a7bcc"],
		symbol: (
			<>
				<path
					d="M9.300 2.600H14.700A1.400 1.400 0 0 1 16.100 4V5.200A1.400 1.400 0 0 1 14.700 6.600H9.300A1.400 1.400 0 0 1 7.900 5.200V4A1.400 1.400 0 0 1 9.300 2.600Z"
					fill="var(--b)"
				/>
				<path
					fillRule="evenodd"
					d="M6.200 4.300H6.700V5.400A2.600 2.600 0 0 0 9.300 8H14.700A2.600 2.600 0 0 0 17.300 5.400V4.300H17.800A2.400 2.400 0 0 1 20.200 6.700V19A2.400 2.400 0 0 1 17.800 21.400H6.200A2.400 2.400 0 0 1 3.800 19V6.700A2.400 2.400 0 0 1 6.200 4.300ZM8.58 11.58A0.5 0.5 0 0 1 9.08 11.1L10.95 11.1A0.5 0.5 0 0 1 11.43 11.73L10.1 16.63A0.5 0.5 0 0 1 9.62 17L8.92 17A0.5 0.5 0 0 1 8.42 16.48ZM13.28 11.58A0.5 0.5 0 0 1 13.78 11.1L15.65 11.1A0.5 0.5 0 0 1 16.13 11.73L14.8 16.63A0.5 0.5 0 0 1 14.32 17L13.62 17A0.5 0.5 0 0 1 13.12 16.48Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "exitlag",
		names: ["exitlag"],
		exe: ["exitlag"],
		petals: "daisy",
		colors: ["#ee5058", "#6d0c16"],
		symbol: (
			<>
				<path
					d="M3.57 3.51A0.35 0.35 0 0 1 3.88 3L8.29 3A0.35 0.35 0 0 1 8.6 3.19L13.21 11.84A0.35 0.35 0 0 1 13.21 12.16L8.6 20.81A0.35 0.35 0 0 1 8.29 21L3.88 21A0.35 0.35 0 0 1 3.57 20.49L8.01 12.16A0.35 0.35 0 0 0 8.01 11.84ZM2.58 8.36A0.25 0.25 0 0 1 2.8 8L4.05 8A0.25 0.25 0 0 1 4.27 8.13L6.33 11.88A0.25 0.25 0 0 1 6.33 12.12L4.27 15.87A0.25 0.25 0 0 1 4.05 16L2.8 16A0.25 0.25 0 0 1 2.58 15.64L4.34 12.11A0.25 0.25 0 0 0 4.34 11.89Z"
					fill="var(--b)"
				/>
				<path
					d="M21.24 3.51A0.35 0.35 0 0 0 20.93 3L16.91 3A0.35 0.35 0 0 0 16.6 3.19L13.58 8.94A0.35 0.35 0 0 0 13.58 9.26L14.92 11.84A0.35 0.35 0 0 1 14.92 12.16L13.58 14.74A0.35 0.35 0 0 0 13.58 15.06L16.6 20.81A0.35 0.35 0 0 0 16.91 21L20.93 21A0.35 0.35 0 0 0 21.24 20.49L16.98 12.16A0.35 0.35 0 0 1 16.98 11.84Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "wo-mic",
		names: ["wo mic", "wo-mic", "womic"],
		exe: ["wo mic", "womic"],
		petals: "clover",
		colors: ["#ff9a2e", "#cc4a10"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M12 2.500A3.700 3.700 0 0 1 15.700 6.200V10.300A3.700 3.700 0 0 1 8.300 10.300V6.200A3.700 3.700 0 0 1 12 2.500ZM12.600 5.900V7.200H15.700V5.900ZM12.600 9V10.300H15.700V9Z"
					fill="var(--a)"
				/>
				<path
					d="M5.100 9.600V10.300A6.900 6.900 0 0 0 18.900 10.300V9.600M12 17.400V20.200M8.200 20.300H15.800"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.2}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	}
];
