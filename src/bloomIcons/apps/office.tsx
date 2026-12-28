import type { BloomApp } from "../types";

export const office: BloomApp[] = [
	{
		id: "word",
		names: ["word", "microsoft word"],
		exe: ["winword"],
		petals: "clover",
		colors: ["#6cb8ff", "#1a5bb8"],
		symbol: (
			<>
				<path
					d="M2.67 5.84A0.7 0.7 0 0 1 3.36 5L5.33 5A0.7 0.7 0 0 1 6.02 5.56L7.39 12.2L8.36 8.52A0.7 0.7 0 0 1 9.04 8L10.56 8A0.7 0.7 0 0 1 11.24 8.52L12.21 12.2L13.58 5.56A0.7 0.7 0 0 1 14.27 5L16.24 5A0.7 0.7 0 0 1 16.93 5.84L14.32 18.44A0.7 0.7 0 0 1 13.63 19L11.64 19A0.7 0.7 0 0 1 10.96 18.48L9.8 14.07L8.64 18.48A0.7 0.7 0 0 1 7.96 19L5.97 19A0.7 0.7 0 0 1 5.28 18.44Z"
					fill="var(--a)"
				/>
				<path
					d="M18.37 5.63A0.8 0.8 0 0 1 19.15 5L20.7 5A0.8 0.8 0 0 1 21.5 5.8L21.5 6.7A0.8 0.8 0 0 1 20.7 7.5L18.96 7.5A0.8 0.8 0 0 1 18.17 6.53Z"
					fill="var(--b)"
				/>
				<path
					d="M17.14 11.38A0.8 0.8 0 0 1 17.92 10.75L20.7 10.75A0.8 0.8 0 0 1 21.5 11.55L21.5 12.45A0.8 0.8 0 0 1 20.7 13.25L17.73 13.25A0.8 0.8 0 0 1 16.95 12.28Z"
					fill="var(--b)"
				/>
				<path
					d="M15.91 17.13A0.8 0.8 0 0 1 16.7 16.5L20.7 16.5A0.8 0.8 0 0 1 21.5 17.3L21.5 18.2A0.8 0.8 0 0 1 20.7 19L16.5 19A0.8 0.8 0 0 1 15.72 18.03Z"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "excel",
		names: ["excel", "microsoft excel"],
		exe: ["excel"],
		petals: "clover",
		colors: ["#6fd69a", "#1b7f47"],
		symbol: (
			<>
				<path
					d="M3.21 6.08A0.7 0.7 0 0 1 3.8 5L6.32 5A0.7 0.7 0 0 1 6.91 5.32L9.2 8.8L11.49 5.32A0.7 0.7 0 0 1 12.08 5L14.6 5A0.7 0.7 0 0 1 15.19 6.08L11.3 12L15.19 17.92A0.7 0.7 0 0 1 14.6 19L12.08 19A0.7 0.7 0 0 1 11.49 18.68L9.2 15.2L6.91 18.68A0.7 0.7 0 0 1 6.32 19L3.8 19A0.7 0.7 0 0 1 3.21 17.92L7.1 12Z"
					fill="var(--a)"
				/>
				<path
					d="M18.1 5H20.7A0.8 0.8 0 0 1 21.5 5.8V7.9A0.8 0.8 0 0 1 20.7 8.7H18.1A0.8 0.8 0 0 1 17.3 7.9V5.8A0.8 0.8 0 0 1 18.1 5Z"
					fill="var(--b)"
				/>
				<path
					d="M14.9 10.15H20.7A0.8 0.8 0 0 1 21.5 10.95V13.05A0.8 0.8 0 0 1 20.7 13.85H14.9A0.8 0.8 0 0 1 14.1 13.05V10.95A0.8 0.8 0 0 1 14.9 10.15Z"
					fill="var(--b)"
				/>
				<path
					d="M18.1 15.3H20.7A0.8 0.8 0 0 1 21.5 16.1V18.2A0.8 0.8 0 0 1 20.7 19H18.1A0.8 0.8 0 0 1 17.3 18.2V16.1A0.8 0.8 0 0 1 18.1 15.3Z"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "powerpoint",
		names: ["powerpoint", "microsoft powerpoint"],
		exe: ["powerpnt"],
		petals: "clover",
		colors: ["#ffb07a", "#c8421d"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M3.3 5H8.5A4.8 4.8 0 0 1 8.5 14.6H6.2V18.3A0.7 0.7 0 0 1 5.5 19H3.3A0.7 0.7 0 0 1 2.6 18.3V5.7A0.7 0.7 0 0 1 3.3 5ZM6.2 8.6V11H8.5A1.2 1.2 0 0 0 8.5 8.6Z"
					fill="var(--a)"
				/>
				<path
					d="M14.7 4.05A8.9 8.9 0 0 1 21.1 10.85H15.35A6.2 6.2 0 0 0 13.9 5.9Z"
					fill="var(--b)"
					stroke="var(--b)"
					strokeWidth={0.8}
					strokeLinejoin="round"
				/>
				<path
					d="M21.1 13.05A8.9 8.9 0 0 1 8 18.95V16H8.9A6.2 6.2 0 0 0 14.95 13.05Z"
					fill="var(--b)"
					stroke="var(--b)"
					strokeWidth={0.8}
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "access",
		names: ["=access", "microsoft access"],
		exe: ["msaccess"],
		petals: "clover",
		colors: ["#ff8fa3", "#a4262c"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M7.48 5.46A0.7 0.7 0 0 1 8.14 5L10.66 5A0.7 0.7 0 0 1 11.32 5.46L15.95 18.06A0.7 0.7 0 0 1 15.3 19L13.19 19A0.7 0.7 0 0 1 12.53 18.54L11.72 16.34L7.08 16.34L6.27 18.54A0.7 0.7 0 0 1 5.61 19L3.5 19A0.7 0.7 0 0 1 2.85 18.06ZM9.17 10.67A0.25 0.25 0 0 1 9.63 10.67L10.67 13.48A0.25 0.25 0 0 1 10.44 13.82L8.36 13.82A0.25 0.25 0 0 1 8.13 13.48Z"
					fill="var(--a)"
				/>
				<path
					d="M12.71 4.21A5.9 1.7 0 0 1 21.1 5.75A5.9 1.7 0 0 1 13.88 7.41ZM14.61 9.39A5.9 1.7 0 0 0 21.1 7.7V11A5.9 1.7 0 0 1 15.81 12.69ZM16.57 14.75A5.9 1.7 0 0 0 21.1 13.1V16.4A5.9 1.7 0 0 1 17.73 17.94Z"
					fill="var(--b)"
					stroke="var(--b)"
					strokeWidth={0.8}
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "onenote",
		names: ["onenote", "microsoft onenote"],
		exe: ["onenote", "onenoteim"],
		petals: "seven",
		colors: ["#d6b4ff", "#6b2fb8"],
		symbol: (
			<>
				<path
					d="M3 5.7A0.7 0.7 0 0 1 3.7 5L7.13 5A0.3 0.3 0 0 1 7.39 5.14L12.6 13.63L12.6 5.7A0.7 0.7 0 0 1 13.3 5L15.2 5A0.7 0.7 0 0 1 15.9 5.7L15.9 18.3A0.7 0.7 0 0 1 15.2 19L11.77 19A0.3 0.3 0 0 1 11.51 18.86L6.3 10.37L6.3 18.3A0.7 0.7 0 0 1 5.6 19L3.7 19A0.7 0.7 0 0 1 3 18.3Z"
					fill="var(--a)"
				/>
				<path
					d="M17.3 5H20.2A1.3 1.3 0 0 1 21.5 6.3V7.4A1.3 1.3 0 0 1 20.2 8.7H17.3ZM17.3 10.15H20.2A1.3 1.3 0 0 1 21.5 11.45V12.55A1.3 1.3 0 0 1 20.2 13.85H17.3ZM17.3 15.3H20.2A1.3 1.3 0 0 1 21.5 16.6V17.7A1.3 1.3 0 0 1 20.2 19H17.3Z"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "publisher",
		names: ["=publisher", "microsoft publisher"],
		exe: ["mspub"],
		petals: "clover",
		colors: ["#8ff0e2", "#0f7c7c"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M3.3 5H8.5A4.8 4.8 0 0 1 8.5 14.6H6.2V18.3A0.7 0.7 0 0 1 5.5 19H3.3A0.7 0.7 0 0 1 2.6 18.3V5.7A0.7 0.7 0 0 1 3.3 5ZM6.2 8.6V11H8.5A1.2 1.2 0 0 0 8.5 8.6Z"
					fill="var(--a)"
				/>
				<path
					d="M15.8 5H20.5A1 1 0 0 1 21.5 6V12.9A1 1 0 0 1 20.5 13.9H15.8A1 1 0 0 1 14.8 12.9V6A1 1 0 0 1 15.8 5Z"
					fill="var(--b)"
				/>
				<path
					d="M8.75 15.6H20.5A1 1 0 0 1 21.5 16.6V18A1 1 0 0 1 20.5 19H8.75A1 1 0 0 1 7.75 18V16.6A1 1 0 0 1 8.75 15.6Z"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "visio",
		names: ["visio", "microsoft visio"],
		exe: ["visio"],
		petals: "clover",
		colors: ["#8cc8ff", "#3b43c4"],
		symbol: (
			<>
				<path
					d="M2.81 5.92A0.7 0.7 0 0 1 3.48 5L5.6 5A0.7 0.7 0 0 1 6.26 5.48L9 13.55L11.74 5.48A0.7 0.7 0 0 1 12.4 5L14.52 5A0.7 0.7 0 0 1 15.19 5.92L10.91 18.52A0.7 0.7 0 0 1 10.25 19L7.75 19A0.7 0.7 0 0 1 7.09 18.52Z"
					fill="var(--a)"
				/>
				<path
					d="M18.13 4.27A0.8 0.8 0 0 1 19.27 4.27L21.23 6.23A0.8 0.8 0 0 1 21.23 7.37L19.27 9.33A0.8 0.8 0 0 1 18.13 9.33L16.17 7.37A0.8 0.8 0 0 1 16.17 6.23Z"
					fill="var(--b)"
				/>
				<path
					d="M16.9 11.3H19.9A1 1 0 0 1 20.9 12.3V14.9A1 1 0 0 1 19.9 15.9H16.9A1 1 0 0 1 15.9 14.9V12.3A1 1 0 0 1 16.9 11.3Z"
					fill="var(--b)"
				/>
				<circle cx="15.2" cy="19" r="2.5" fill="var(--b)" />
			</>
		)
	},
	{
		id: "project",
		names: ["=project", "microsoft project"],
		exe: ["winproj"],
		petals: "clover",
		colors: ["#9cf0ad", "#1f7a43"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M3.3 5H8.5A4.8 4.8 0 0 1 8.5 14.6H6.2V18.3A0.7 0.7 0 0 1 5.5 19H3.3A0.7 0.7 0 0 1 2.6 18.3V5.7A0.7 0.7 0 0 1 3.3 5ZM6.2 8.6V11H8.5A1.2 1.2 0 0 0 8.5 8.6Z"
					fill="var(--a)"
				/>
				<path
					d="M15.7 5H17A1 1 0 0 1 18 6V7.5A1 1 0 0 1 17 8.5H15.7A1 1 0 0 1 14.7 7.5V6A1 1 0 0 1 15.7 5Z"
					fill="var(--b)"
				/>
				<path
					d="M15.7 10.2H18.7A1 1 0 0 1 19.7 11.2V12.7A1 1 0 0 1 18.7 13.7H15.7A1 1 0 0 1 14.7 12.7V11.2A1 1 0 0 1 15.7 10.2Z"
					fill="var(--b)"
				/>
				<path
					d="M8.75 15.5H20.5A1 1 0 0 1 21.5 16.5V18A1 1 0 0 1 20.5 19H8.75A1 1 0 0 1 7.75 18V16.5A1 1 0 0 1 8.75 15.5Z"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "onedrive",
		names: ["onedrive", "microsoft onedrive"],
		exe: ["onedrive"],
		petals: "clover",
		colors: ["#9be0ff", "#1378d8"],
		symbol: (
			<>
				<path
					d="M3 13.9A4.2 4.2 0 0 1 9 10.1L20.2 15.5A3.6 3.6 0 0 1 17.3 17.9H7A4 4 0 0 1 3 13.9Z"
					fill="var(--a)"
					stroke="var(--a)"
					strokeWidth={0.8}
					strokeLinejoin="round"
				/>
				<path
					d="M8.2 7.8A5.7 5.7 0 0 1 18 9.2A4.2 4.2 0 0 1 21.2 13.6L10.4 8.4Q9.4 7.9 8.2 7.8Z"
					fill="var(--b)"
					stroke="var(--b)"
					strokeWidth={0.8}
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "sharepoint",
		names: ["sharepoint", "microsoft sharepoint"],
		exe: ["sharepoint"],
		petals: "clover",
		colors: ["#8ff2dc", "#03787c"],
		symbol: (
			<>
				<path
					d="M10.35 8.3C9.55 7.15 8.9 6.55 7.4 6.55C5.65 6.55 4.4 7.65 4.4 9.15C4.4 10.95 5.75 11.45 7.4 12C9.25 12.75 10.65 13.25 10.65 14.75C10.65 16.35 9.05 17.45 7.4 17.45C5.6 17.45 5.15 16.75 4.25 15.45"
					fill="none"
					stroke="var(--a)"
					strokeWidth={3.1}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<circle cx="17.4" cy="7" r="4.1" fill="var(--b)" />
				<circle cx="17.6" cy="15.4" r="2.9" fill="var(--b)" />
				<circle cx="13.7" cy="19.2" r="1.9" fill="var(--b)" />
			</>
		)
	},
	{
		id: "google-drive",
		names: ["google drive"],
		exe: ["googledrivesync"],
		petals: "clover",
		colors: ["#7ad8ff", "#1a73e8"],
		symbol: (
			<>
				<path
					d="M9.75 4.72A2.6 2.6 0 0 1 14.25 4.72L14.57 5.27A0.7 0.7 0 0 1 14.57 5.97L9.86 14.13A0.5 0.5 0 0 1 9.43 14.38L5.39 14.38A0.7 0.7 0 0 1 4.78 13.33Z"
					fill="var(--a)"
				/>
				<path
					d="M9.75 4.72A2.6 2.6 0 0 1 14.25 4.72L14.57 5.27A0.7 0.7 0 0 1 14.57 5.97L9.86 14.13A0.5 0.5 0 0 1 9.43 14.38L5.39 14.38A0.7 0.7 0 0 1 4.78 13.33Z"
					transform="rotate(120 12 13.99)"
					fill="var(--b)"
				/>
				<path
					d="M9.75 4.72A2.6 2.6 0 0 1 14.25 4.72L14.57 5.27A0.7 0.7 0 0 1 14.57 5.97L9.86 14.13A0.5 0.5 0 0 1 9.43 14.38L5.39 14.38A0.7 0.7 0 0 1 4.78 13.33Z"
					transform="rotate(240 12 13.99)"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "google-docs",
		names: ["google docs", "google documentos", "documentos de google"],
		petals: "clover",
		colors: ["#8dc2ff", "#1a73e8"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M6.8 2.7H13A.6 .6 0 0 1 13.6 3.3V7.3A1.2 1.2 0 0 0 14.8 8.5H18.8A.6 .6 0 0 1 19.4 9.1V19.1A2.2 2.2 0 0 1 17.2 21.3H6.8A2.2 2.2 0 0 1 4.6 19.1V4.9A2.2 2.2 0 0 1 6.8 2.7ZM8.3 10.6H15.7A0.9 0.9 0 0 1 16.6 11.5V11.5A0.9 0.9 0 0 1 15.7 12.4H8.3A0.9 0.9 0 0 1 7.4 11.5V11.5A0.9 0.9 0 0 1 8.3 10.6ZM8.3 13.9H15.7A0.9 0.9 0 0 1 16.6 14.8V14.8A0.9 0.9 0 0 1 15.7 15.7H8.3A0.9 0.9 0 0 1 7.4 14.8V14.8A0.9 0.9 0 0 1 8.3 13.9ZM8.3 17.2H12.3A0.9 0.9 0 0 1 13.2 18.1V18.1A0.9 0.9 0 0 1 12.3 19H8.3A0.9 0.9 0 0 1 7.4 18.1V18.1A0.9 0.9 0 0 1 8.3 17.2Z"
					fill="var(--a)"
				/>
				<path
					d="M15.4 3.6V6.7H18.5Z"
					fill="var(--b)"
					stroke="var(--b)"
					strokeWidth={0.8}
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "google-sheets",
		names: ["google sheets", "hojas de calculo de google"],
		petals: "clover",
		colors: ["#8cf0b0", "#0a8a46"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M6.8 2.7H13A.6 .6 0 0 1 13.6 3.3V7.3A1.2 1.2 0 0 0 14.8 8.5H18.8A.6 .6 0 0 1 19.4 9.1V19.1A2.2 2.2 0 0 1 17.2 21.3H6.8A2.2 2.2 0 0 1 4.6 19.1V4.9A2.2 2.2 0 0 1 6.8 2.7ZM7.6 10.2H10.7A0.5 0.5 0 0 1 11.2 10.7V11.8A0.5 0.5 0 0 1 10.7 12.3H7.6A0.5 0.5 0 0 1 7.1 11.8V10.7A0.5 0.5 0 0 1 7.6 10.2ZM13.2 10.2H16.3A0.5 0.5 0 0 1 16.8 10.7V11.8A0.5 0.5 0 0 1 16.3 12.3H13.2A0.5 0.5 0 0 1 12.7 11.8V10.7A0.5 0.5 0 0 1 13.2 10.2ZM7.6 13.8H10.7A0.5 0.5 0 0 1 11.2 14.3V15.4A0.5 0.5 0 0 1 10.7 15.9H7.6A0.5 0.5 0 0 1 7.1 15.4V14.3A0.5 0.5 0 0 1 7.6 13.8ZM13.2 13.8H16.3A0.5 0.5 0 0 1 16.8 14.3V15.4A0.5 0.5 0 0 1 16.3 15.9H13.2A0.5 0.5 0 0 1 12.7 15.4V14.3A0.5 0.5 0 0 1 13.2 13.8ZM7.6 17.4H10.7A0.5 0.5 0 0 1 11.2 17.9V19A0.5 0.5 0 0 1 10.7 19.5H7.6A0.5 0.5 0 0 1 7.1 19V17.9A0.5 0.5 0 0 1 7.6 17.4ZM13.2 17.4H16.3A0.5 0.5 0 0 1 16.8 17.9V19A0.5 0.5 0 0 1 16.3 19.5H13.2A0.5 0.5 0 0 1 12.7 19V17.9A0.5 0.5 0 0 1 13.2 17.4Z"
					fill="var(--a)"
				/>
				<path
					d="M15.4 3.6V6.7H18.5Z"
					fill="var(--b)"
					stroke="var(--b)"
					strokeWidth={0.8}
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "google-slides",
		names: ["google slides", "presentaciones de google"],
		petals: "five",
		colors: ["#ffe08a", "#f4b400"],
		ink: "#5c4300",
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M5.2 4.9H18.8A2.6 2.6 0 0 1 21.4 7.5V16.5A2.6 2.6 0 0 1 18.8 19.1H5.2A2.6 2.6 0 0 1 2.6 16.5V7.5A2.6 2.6 0 0 1 5.2 4.9ZM6.1 7.4H17.9A1 1 0 0 1 18.9 8.4V15.6A1 1 0 0 1 17.9 16.6H6.1A1 1 0 0 1 5.1 15.6V8.4A1 1 0 0 1 6.1 7.4Z"
					fill="var(--a)"
				/>
				<path
					d="M7.5 9H16.5A0.8 0.8 0 0 1 17.3 9.8V14.2A0.8 0.8 0 0 1 16.5 15H7.5A0.8 0.8 0 0 1 6.7 14.2V9.8A0.8 0.8 0 0 1 7.5 9Z"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "google-calendar",
		names: ["google calendar", "calendario de google"],
		petals: "clover",
		colors: ["#a8c8ff", "#1a73e8"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M6 3H18A3 3 0 0 1 21 6V15.8L15.8 21H6A3 3 0 0 1 3 18V6A3 3 0 0 1 6 3ZM7 7.4H9.3A2.65 2.65 0 0 1 11.37 11.7A2.65 2.65 0 0 1 9.3 16H7A1 1 0 0 1 7 14H9.3A0.65 0.65 0 0 0 9.3 12.7H7.8A1 1 0 0 1 7.8 10.7H9.3A0.65 0.65 0 0 0 9.3 9.4H7A1 1 0 0 1 7 7.4ZM15.06 7.56A0.5 0.5 0 0 1 15.42 7.4L16.6 7.4A0.6 0.6 0 0 1 17.2 8L17.2 15.3A0.7 0.7 0 0 1 16.5 16L15.8 16A0.7 0.7 0 0 1 15.1 15.3L15.1 10.47A0.1 0.1 0 0 0 14.95 10.38L14.48 10.63A0.6 0.6 0 0 1 13.6 10.1L13.6 9.34A0.6 0.6 0 0 1 13.76 8.93Z"
					fill="var(--a)"
				/>
				<path
					d="M20.4 17.2H17.6L17.2 17.6V20.4Z"
					fill="var(--b)"
					stroke="var(--b)"
					strokeWidth={0.8}
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "google-keep",
		names: ["google keep"],
		petals: "daisy",
		colors: ["#ffe68a", "#f9ab00"],
		ink: "#5c4300",
		symbol: (
			<>
				<path
					d="M9.3 17.3C9.3 15.9 8.4 15 7.5 14.1A6.4 6.4 0 1 1 16.5 14.1C15.6 15 14.7 15.9 14.7 17.3Z"
					fill="var(--a)"
				/>
				<path
					d="M10.1 18.7H13.9A1.1 1.1 0 0 1 13.9 20.9H10.1A1.1 1.1 0 0 1 10.1 18.7Z"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "notion",
		names: ["notion"],
		exe: ["notion"],
		petals: "clover",
		colors: ["#8d95a5", "#2a2e37"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M8.2 6.2H19.2A2 2 0 0 1 21.2 8.2V19.2A2 2 0 0 1 19.2 21.2H8.2A2 2 0 0 1 6.2 19.2V8.2A2 2 0 0 1 8.2 6.2ZM9.3 9.2H12L16.2 15.4V11.2H15.2V9.2H19V11.2H18.2V18.2H15.9L11.4 11.6V16.2H12.4V18.2H8.6V16.2H9.4V11.2H8.6V9.2Z"
					fill="var(--a)"
				/>
				<path
					d="M3.08 2.92A0.4 0.4 0 0 1 3.37 2.8L15.38 2.8A1.4 1.4 0 0 1 16.15 3.04L17.15 3.7A0.6 0.6 0 0 1 16.82 4.8L7.78 4.8A1.4 1.4 0 0 0 6.79 5.21L5.21 6.79A1.4 1.4 0 0 0 4.8 7.78L4.8 16.53A0.6 0.6 0 0 1 3.71 16.88L3.06 15.97A1.4 1.4 0 0 1 2.8 15.15L2.8 3.37A0.4 0.4 0 0 1 2.92 3.08Z"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "obsidian",
		names: ["obsidian"],
		exe: ["obsidian"],
		petals: "seven",
		colors: ["#c8b0ff", "#6a46c4"],
		symbol: (
			<>
				<path
					d="M10.9 3.4L12.3 3C11.6 5.6 11.4 8.4 11.6 11C9.9 10 8 9.2 6.2 8.8Z"
					fill="var(--a)"
					stroke="var(--a)"
					strokeWidth={0.9}
					strokeLinejoin="round"
				/>
				<path
					d="M14.1 3.2L16.7 7.4L17.7 11.2L20 15.3C17.8 13.8 15.4 12.6 13.3 11.9C13 9 13.2 6 14.1 3.2Z"
					fill="var(--a)"
					stroke="var(--a)"
					strokeWidth={0.9}
					strokeLinejoin="round"
				/>
				<path
					d="M5.6 10.4C7.6 10.8 9.4 11.7 10.9 12.7C10.6 15.4 9.6 17.6 7.9 19.5L3.9 15.4Z"
					fill="var(--b)"
					stroke="var(--b)"
					strokeWidth={0.9}
					strokeLinejoin="round"
				/>
				<path
					d="M12.7 13.4C15.2 14.2 17.6 15.6 19.5 17.1L17.1 20.6C16.8 21 16.4 21.1 15.9 21.1L9.6 20.3C11.3 18.3 12.4 16 12.7 13.4Z"
					fill="var(--a)"
					stroke="var(--a)"
					strokeWidth={0.9}
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "todoist",
		names: ["todoist"],
		exe: ["todoist"],
		petals: "clover",
		colors: ["#ff9c8c", "#db4035"],
		symbol: (
			<>
				<path
					d="M3.9 7.2L8.5 9.8L20.1 3.8"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.5}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M3.9 12.3L8.5 14.9L20.1 8.9"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.5}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M3.9 17.4L8.5 20L20.1 14"
					fill="none"
					stroke="var(--b)"
					strokeWidth={2.5}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "trello",
		names: ["trello"],
		exe: ["trello"],
		petals: "six",
		colors: ["#8ccbff", "#0067b8"],
		symbol: (
			<>
				<path
					d="M3.5 6.2a2.7 2.7 0 0 1 2.7-2.7h11.6a2.7 2.7 0 0 1 2.7 2.7v11.6a2.7 2.7 0 0 1-2.7 2.7H6.2a2.7 2.7 0 0 1-2.7-2.7zM6.5 6.5h4.2v9.5H6.5zM12.8 6.5h4.7v5.2h-4.7z"
					fill="var(--a)"
					fillRule="evenodd"
				/>
			</>
		)
	},
	{
		id: "evernote",
		names: ["evernote"],
		exe: ["evernote"],
		petals: "seven",
		colors: ["#a6f0a0", "#1f9d55"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M9 3.1C11.4 2.5 14.4 2.5 16.4 3.4C18.9 4.6 20 7 20.4 10.1C20.8 13.2 20.8 15.8 20.2 18.1C19.9 19.9 18.1 21.4 15.7 21.4C13.3 21.4 11.6 19.9 11.6 17.9C11.6 16.3 12.8 15.1 14.4 15.1C15.3 15.1 15.9 15.7 15.9 16.4C15.9 17.1 15.4 17.5 14.8 17.6C14.3 17.7 14.1 17.9 14.1 18.2C14.1 18.8 14.7 19.1 15.4 19.1C16.6 19.1 17.1 17.9 17.1 16.2C17.1 14.6 16.4 13.5 15.2 13.3C14.4 13.2 13.7 13.5 13.1 14C13.5 11.6 13.3 9.4 12.7 7.4A.7 .7 0 0 0 11.4 7.9C11.9 9.6 12.1 11.2 11.9 12.8C11.7 15.3 10.6 16.9 8.6 16.9C5.1 16.9 2.9 13.3 2.9 9.6A.6 .6 0 0 1 3.5 9H7.1A1.9 1.9 0 0 0 9 7.1ZM15.55 8.4a1.05 1.05 0 1 0 2.1 0a1.05 1.05 0 1 0 -2.1 0Z"
					fill="var(--a)"
				/>
				<path
					d="M7.4 4V6.6A.5 .5 0 0 1 6.9 7.1H4Z"
					fill="var(--a)"
					stroke="var(--a)"
					strokeWidth={0.8}
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "acrobat",
		names: [
			"acrobat",
			"adobe acrobat",
			"acrobat reader",
			"adobe acrobat reader",
			"lector de acrobat",
			"adobe reader"
		],
		exe: ["acrobat", "acrord32"],
		petals: "clover",
		colors: ["#ff8f80", "#c81e1e"],
		symbol: (
			<path
				d="M12 4.5C10.81 4.5 9.85 5.62 9.85 7C9.85 9.6 11.52 8.77 13.82 12.75C16.12 16.73 14.56 17.76 16.81 19.06C18.01 19.75 19.46 19.48 20.05 18.45C20.65 17.42 20.16 16.03 18.96 15.34C16.71 14.04 16.6 15.9 12 15.9C7.4 15.9 7.29 14.04 5.04 15.34C3.84 16.03 3.35 17.42 3.95 18.45C4.54 19.48 5.99 19.75 7.19 19.06C9.44 17.76 7.88 16.73 10.18 12.75C12.48 8.77 14.15 9.6 14.15 7C14.15 5.62 13.19 4.5 12 4.5Z"
				fill="none"
				stroke="var(--a)"
				strokeWidth={2}
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		)
	},
	{
		id: "foxit",
		names: ["foxit", "foxit reader", "foxit pdf"],
		exe: ["foxitreader", "foxitpdfreader"],
		petals: "six",
		colors: ["#ffc27a", "#f2651c"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M12 21.4C11 21.4 10.3 20.7 9.7 19.8C7.7 17.5 4.6 15.7 3.5 12.7C2.8 10.4 2.8 6.6 3.2 3.8C3.3 3 4.2 2.7 4.8 3.3L8.7 7.3C9.7 6.9 10.8 6.7 12 6.7C13.2 6.7 14.3 6.9 15.3 7.3L19.2 3.3C19.8 2.7 20.7 3 20.8 3.8C21.2 6.6 21.2 10.4 20.5 12.7C19.4 15.7 16.3 17.5 14.3 19.8C13.7 20.7 13 21.4 12 21.4ZM7.3 12.6a1.1 1.1 0 1 0 2.2 0a1.1 1.1 0 1 0 -2.2 0ZM14.5 12.6a1.1 1.1 0 1 0 2.2 0a1.1 1.1 0 1 0 -2.2 0ZM10.8 18.2H13.2A.4 .4 0 0 1 13.5 18.9L12.5 20A.7 .7 0 0 1 11.5 20L10.5 18.9A.4 .4 0 0 1 10.8 18.2Z"
					fill="var(--a)"
				/>
				<path
					d="M5.2 6.2L7.4 8.5C6.5 9.1 5.8 9.8 5.2 10.7C5 9.2 5 7.6 5.2 6.2ZM18.8 6.2L16.6 8.5C17.5 9.1 18.2 9.8 18.8 10.7C19 9.2 19 7.6 18.8 6.2Z"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "sumatra-pdf",
		names: ["sumatra", "sumatra pdf"],
		exe: ["sumatrapdf"],
		petals: "clover",
		colors: ["#9ad8ff", "#2b6cb0"],
		symbol: (
			<>
				<path d="M3 6.8c2.7-1.1 5.7-1 8.7.6v12.3c-3-1.6-6-1.7-8.7-.6z" fill="var(--a)" />
				<path d="M21 6.8c-2.7-1.1-5.7-1-8.7.6v12.3c3-1.6 6-1.7 8.7-.6z" fill="var(--b)" />
			</>
		)
	},
	{
		id: "libreoffice",
		names: ["libreoffice", "libre office"],
		exe: ["soffice"],
		petals: "clover",
		colors: ["#a0e8c0", "#15a06a"],
		symbol: (
			<>
				<path
					d="M11.6 3.9H6.4A1.6 1.6 0 0 0 4.8 5.5V18.5A1.6 1.6 0 0 0 6.4 20.1H17.6A1.6 1.6 0 0 0 19.2 18.5V11.6Z"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.4}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M15.1 3.3H19.8V8Z"
					fill="var(--a)"
					stroke="var(--a)"
					strokeWidth={1.2}
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "libreoffice-writer",
		names: ["libreoffice writer"],
		exe: ["swriter"],
		petals: "clover",
		colors: ["#8ccbff", "#1c5fb8"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M5.6 2.7H14.4A2.2 2.2 0 0 1 16.6 4.9V11A1.6 1.6 0 0 1 16.13 12.13L7.53 20.73A1.6 1.6 0 0 1 6.4 21.2H5.6A2.2 2.2 0 0 1 3.4 19V4.9A2.2 2.2 0 0 1 5.6 2.7ZM6.95 6.1H13.05A0.85 0.85 0 0 1 13.9 6.95V6.95A0.85 0.85 0 0 1 13.05 7.8H6.95A0.85 0.85 0 0 1 6.1 6.95V6.95A0.85 0.85 0 0 1 6.95 6.1ZM6.95 9.3H13.05A0.85 0.85 0 0 1 13.9 10.15V10.15A0.85 0.85 0 0 1 13.05 11H6.95A0.85 0.85 0 0 1 6.1 10.15V10.15A0.85 0.85 0 0 1 6.95 9.3ZM6.95 12.5H10.65A0.85 0.85 0 0 1 11.5 13.35V13.35A0.85 0.85 0 0 1 10.65 14.2H6.95A0.85 0.85 0 0 1 6.1 13.35V13.35A0.85 0.85 0 0 1 6.95 12.5Z"
					fill="var(--a)"
				/>
				<path
					d="M17.69 11.31A1 1 0 0 1 19.11 11.31L21.19 13.39A1 1 0 0 1 21.19 14.81L14.69 21.31A0.4 0.4 0 0 1 14.47 21.42L11.09 21.98A0.5 0.5 0 0 1 10.52 21.41L11.08 18.03A0.4 0.4 0 0 1 11.19 17.81Z"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "libreoffice-calc",
		names: ["libreoffice calc"],
		exe: ["scalc"],
		petals: "clover",
		colors: ["#9fe9aa", "#127a33"],
		symbol: (
			<>
				<rect x="4" y="11" width="4" height="9" rx="1" fill="var(--a)" />
				<rect x="10" y="7" width="4" height="13" rx="1" fill="var(--a)" />
				<rect x="16" y="4" width="4" height="16" rx="1" fill="var(--a)" />
				<rect x="3" y="20.2" width="18" height="1.6" rx="0.8" fill="var(--b)" />
			</>
		)
	},
	{
		id: "libreoffice-impress",
		names: ["libreoffice impress"],
		exe: ["simpress"],
		petals: "clover",
		colors: ["#ffc27a", "#d9531e"],
		symbol: (
			<>
				<path d="M3.5 5h17v11.5h-17zM10 8.5v5l4.5-2.5z" fill="var(--a)" fillRule="evenodd" />
				<path d="M12 16.5v3M9 19.5h6" stroke="var(--b)" strokeWidth={2} strokeLinecap="round" />
			</>
		)
	},
	{
		id: "wps-office",
		names: ["wps office", "wps"],
		exe: ["wps", "wpsoffice"],
		petals: "clover",
		colors: ["#ff8a80", "#c8102e"],
		symbol: (
			<>
				<path
					d="M21.07 6.15A0.9 0.9 0 0 0 20.21 5L17.74 5A0.7 0.7 0 0 0 17.06 5.52L13.64 18.12A0.7 0.7 0 0 0 14.32 19L16.87 19A0.7 0.7 0 0 0 17.55 18.49Z"
					fill="var(--b)"
				/>
				<path
					d="M13.7 5.86A0.7 0.7 0 0 0 13.02 5L10.65 5A0.7 0.7 0 0 0 9.97 5.53L6.82 18.13A0.7 0.7 0 0 0 7.5 19L10.05 19A0.7 0.7 0 0 0 10.73 18.46Z"
					fill="var(--b)"
				/>
				<path
					d="M2.93 6.15A0.9 0.9 0 0 1 3.79 5L6.26 5A0.7 0.7 0 0 1 6.94 5.52L10.36 18.12A0.7 0.7 0 0 1 9.68 19L7.13 19A0.7 0.7 0 0 1 6.45 18.49Z"
					fill="var(--a)"
				/>
				<path
					d="M10.3 5.86A0.7 0.7 0 0 1 10.98 5L13.35 5A0.7 0.7 0 0 1 14.03 5.53L17.18 18.13A0.7 0.7 0 0 1 16.5 19L13.95 19A0.7 0.7 0 0 1 13.27 18.46Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "onlyoffice",
		names: ["onlyoffice", "only office"],
		exe: ["desktopeditors"],
		petals: "ten",
		colors: ["#ffb38a", "#e05a1e"],
		symbol: (
			<>
				<path
					d="M11.41 2.88A1.4 1.4 0 0 1 12.59 2.88L19.86 6.29A0.9 0.9 0 0 1 19.86 7.91L12.59 11.32A1.4 1.4 0 0 1 11.41 11.32L4.14 7.91A0.9 0.9 0 0 1 4.14 6.29Z"
					fill="var(--a)"
				/>
				<path
					d="M4.93 10.24A0.6 0.6 0 0 1 5.48 10.23L11.65 13.23A0.8 0.8 0 0 0 12.35 13.23L18.52 10.23A0.6 0.6 0 0 1 19.07 10.24L20.21 10.86A0.8 0.8 0 0 1 20.18 12.28L12.6 15.91A1.4 1.4 0 0 1 11.4 15.91L3.82 12.28A0.8 0.8 0 0 1 3.79 10.86Z"
					fill="var(--b)"
				/>
				<path
					d="M4.93 14.84A0.6 0.6 0 0 1 5.48 14.83L11.65 17.83A0.8 0.8 0 0 0 12.35 17.83L18.52 14.83A0.6 0.6 0 0 1 19.07 14.84L20.21 15.46A0.8 0.8 0 0 1 20.18 16.88L12.6 20.51A1.4 1.4 0 0 1 11.4 20.51L3.82 16.88A0.8 0.8 0 0 1 3.79 15.46Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "logseq",
		names: ["logseq"],
		exe: ["logseq"],
		petals: "six",
		colors: ["#9ddcff", "#2b78c8"],
		symbol: (
			<>
				<path d="M7.4 15.2a6.6 5.4 0 1 0 13.2 0a6.6 5.4 0 1 0 -13.2 0Z" fill="var(--a)" />
				<ellipse cx="6" cy="8.4" rx="3.1" ry="3.6" transform="rotate(-24 6 8.4)" fill="var(--a)" />
				<ellipse
					cx="13.7"
					cy="5.4"
					rx="3.4"
					ry="2.4"
					transform="rotate(-10 13.7 5.4)"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "asana",
		names: ["asana"],
		exe: ["asana"],
		petals: "seven",
		colors: ["#ff9ab4", "#f0506e"],
		symbol: (
			<>
				<circle cx="12" cy="7" r="4.1" fill="var(--a)" />
				<circle cx="6.7" cy="16.5" r="4.1" fill="var(--a)" />
				<circle cx="17.3" cy="16.5" r="4.1" fill="var(--a)" />
			</>
		)
	},
	{
		id: "clickup",
		names: ["clickup", "click up"],
		exe: ["clickup"],
		petals: "six",
		colors: ["#b69cff", "#6c4cf5"],
		symbol: (
			<>
				<path
					d="M5 10L12 4.4L19 10"
					fill="none"
					stroke="var(--a)"
					strokeWidth={3.5}
					strokeLinecap="butt"
					strokeLinejoin="round"
				/>
				<path
					d="M4.6 15.2C6.4 17.9 9 19.4 12 19.4C15 19.4 17.6 17.9 19.4 15.2"
					fill="none"
					stroke="var(--b)"
					strokeWidth={3.5}
					strokeLinecap="butt"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "anki",
		names: ["anki"],
		exe: ["anki"],
		petals: "clover",
		colors: ["#8fd4ff", "#1f6fb8"],
		symbol: (
			<>
				<path
					d="M4.02 6.96A2.6 2.6 0 0 1 6.23 4.02L15.34 2.74A2.6 2.6 0 0 1 18.28 4.96L19.98 17.04A2.6 2.6 0 0 1 17.77 19.98L8.66 21.26A2.6 2.6 0 0 1 5.72 19.04Z"
					fill="var(--b)"
				/>
				<path
					d="M9.4 9.33A0.9 0.9 0 0 1 10.99 9.11L12 10.56A0.7 0.7 0 0 0 12.57 10.86L14.33 10.89A0.9 0.9 0 0 1 15.03 12.33L13.97 13.74A0.7 0.7 0 0 0 13.86 14.36L14.38 16.05A0.9 0.9 0 0 1 13.22 17.16L11.56 16.59A0.7 0.7 0 0 0 10.92 16.68L9.48 17.69A0.9 0.9 0 0 1 8.06 16.94L8.1 15.17A0.7 0.7 0 0 0 7.82 14.6L6.41 13.54A0.9 0.9 0 0 1 6.69 11.96L8.37 11.45A0.7 0.7 0 0 0 8.83 11Z"
					fill="var(--a)"
				/>
				<path
					d="M15.42 5.1A0.5 0.5 0 0 1 16.3 5.22L16.51 5.81A0.4 0.4 0 0 0 16.76 6.05L17.35 6.24A0.5 0.5 0 0 1 17.51 7.11L17.01 7.49A0.4 0.4 0 0 0 16.86 7.81L16.86 8.43A0.5 0.5 0 0 1 16.08 8.85L15.57 8.5A0.4 0.4 0 0 0 15.22 8.45L14.63 8.64A0.5 0.5 0 0 1 13.99 8.03L14.17 7.43A0.4 0.4 0 0 0 14.1 7.08L13.74 6.58A0.5 0.5 0 0 1 14.13 5.79L14.75 5.77A0.4 0.4 0 0 0 15.06 5.6Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "zotero",
		names: ["zotero"],
		exe: ["zotero"],
		petals: "five",
		colors: ["#ff9a92", "#c62828"],
		symbol: (
			<>
				<path
					d="M14.2 7.6L19.4 7.6L19.4 8.17A0.9 0.9 0 0 1 19.07 8.87L9.8 16.4L4.6 16.4L4.6 15.83A0.9 0.9 0 0 1 4.93 15.13Z"
					fill="var(--b)"
				/>
				<path
					d="M5.7 4.4H18.3A1.1 1.1 0 0 1 19.4 5.5V7.2A1.1 1.1 0 0 1 18.3 8.3H5.7A1.1 1.1 0 0 1 4.6 7.2V5.5A1.1 1.1 0 0 1 5.7 4.4Z"
					fill="var(--a)"
				/>
				<path
					d="M5.7 15.7H18.3A1.1 1.1 0 0 1 19.4 16.8V18.5A1.1 1.1 0 0 1 18.3 19.6H5.7A1.1 1.1 0 0 1 4.6 18.5V16.8A1.1 1.1 0 0 1 5.7 15.7Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "calibre",
		names: ["calibre"],
		exe: ["calibre"],
		petals: "seven",
		colors: ["#a8e88a", "#3a8d17"],
		symbol: (
			<>
				<path
					d="M3.8 3.4H5.8A1.2 1.2 0 0 1 7 4.6V19.4A1.2 1.2 0 0 1 5.8 20.6H3.8A1.2 1.2 0 0 1 2.6 19.4V4.6A1.2 1.2 0 0 1 3.8 3.4Z"
					fill="var(--a)"
				/>
				<path
					fillRule="evenodd"
					d="M2.6 6.3H7A0 0 0 0 1 7 6.3V8A0 0 0 0 1 7 8H2.6A0 0 0 0 1 2.6 8V6.3A0 0 0 0 1 2.6 6.3ZM2.6 16H7A0 0 0 0 1 7 16V17.7A0 0 0 0 1 7 17.7H2.6A0 0 0 0 1 2.6 17.7V16A0 0 0 0 1 2.6 16Z"
					fill="var(--b)"
				/>
				<path
					d="M9.5 6.4H11.1A1.1 1.1 0 0 1 12.2 7.5V19.5A1.1 1.1 0 0 1 11.1 20.6H9.5A1.1 1.1 0 0 1 8.4 19.5V7.5A1.1 1.1 0 0 1 9.5 6.4Z"
					fill="var(--b)"
				/>
				<path
					d="M13.97 6.05A1.2 1.2 0 0 1 14.85 4.59L16.49 4.18A1.2 1.2 0 0 1 17.95 5.05L21.29 18.44A1.2 1.2 0 0 1 20.41 19.9L18.76 20.31A1.2 1.2 0 0 1 17.31 19.44Z"
					fill="var(--a)"
				/>
				<path d="M14.38 7.7L18.36 6.7L18.77 8.35L14.79 9.34Z" fill="var(--b)" />
			</>
		)
	},
	{
		id: "kindle",
		names: ["kindle", "amazon kindle"],
		exe: ["kindle"],
		petals: "clover",
		colors: ["#9fc4ff", "#2f5fb3"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M7.5 2.5H16.5A2.8 2.8 0 0 1 19.3 5.3V18.7A2.8 2.8 0 0 1 16.5 21.5H7.5A2.8 2.8 0 0 1 4.7 18.7V5.3A2.8 2.8 0 0 1 7.5 2.5ZM7.7 4.6H16.3A0.9 0.9 0 0 1 17.2 5.5V16.3A0.9 0.9 0 0 1 16.3 17.2H7.7A0.9 0.9 0 0 1 6.8 16.3V5.5A0.9 0.9 0 0 1 7.7 4.6Z"
					fill="var(--a)"
				/>
				<path
					d="M8.8 6.2H10.8A0.5 0.5 0 0 1 11.3 6.7V8.7A0.5 0.5 0 0 1 10.8 9.2H8.8A0.5 0.5 0 0 1 8.3 8.7V6.7A0.5 0.5 0 0 1 8.8 6.2Z"
					fill="var(--a)"
				/>
				<path
					fillRule="evenodd"
					d="M13.3 6.2H15.1A0.7 0.7 0 0 1 15.8 6.9V6.9A0.7 0.7 0 0 1 15.1 7.6H13.3A0.7 0.7 0 0 1 12.6 6.9V6.9A0.7 0.7 0 0 1 13.3 6.2ZM13.3 8.1H15.1A0.7 0.7 0 0 1 15.8 8.8V8.8A0.7 0.7 0 0 1 15.1 9.5H13.3A0.7 0.7 0 0 1 12.6 8.8V8.8A0.7 0.7 0 0 1 13.3 8.1Z"
					fill="var(--a)"
				/>
				<path
					fillRule="evenodd"
					d="M9.1 10.9H14.9A0.8 0.8 0 0 1 15.7 11.7V11.7A0.8 0.8 0 0 1 14.9 12.5H9.1A0.8 0.8 0 0 1 8.3 11.7V11.7A0.8 0.8 0 0 1 9.1 10.9ZM9.1 13.7H12.5A0.8 0.8 0 0 1 13.3 14.5V14.5A0.8 0.8 0 0 1 12.5 15.3H9.1A0.8 0.8 0 0 1 8.3 14.5V14.5A0.8 0.8 0 0 1 9.1 13.7Z"
					fill="var(--a)"
				/>
				<circle cx="12" cy="19.4" r="0.95" fill="var(--b)" />
			</>
		)
	},
	{
		id: "dropbox",
		names: ["dropbox"],
		exe: ["dropbox"],
		petals: "eight",
		colors: ["#8ac6ff", "#0061ff"],
		symbol: (
			<>
				<path
					d="M7.03 3.58A0.5 0.5 0 0 1 7.57 3.58L11.41 6.08A0.5 0.5 0 0 1 11.41 6.92L7.57 9.42A0.5 0.5 0 0 1 7.03 9.42L3.19 6.92A0.5 0.5 0 0 1 3.19 6.08ZM16.43 3.58A0.5 0.5 0 0 1 16.97 3.58L20.81 6.08A0.5 0.5 0 0 1 20.81 6.92L16.97 9.42A0.5 0.5 0 0 1 16.43 9.42L12.59 6.92A0.5 0.5 0 0 1 12.59 6.08ZM7.03 9.78A0.5 0.5 0 0 1 7.57 9.78L11.41 12.28A0.5 0.5 0 0 1 11.41 13.12L7.57 15.62A0.5 0.5 0 0 1 7.03 15.62L3.19 13.12A0.5 0.5 0 0 1 3.19 12.28ZM16.43 9.78A0.5 0.5 0 0 1 16.97 9.78L20.81 12.28A0.5 0.5 0 0 1 20.81 13.12L16.97 15.62A0.5 0.5 0 0 1 16.43 15.62L12.59 13.12A0.5 0.5 0 0 1 12.59 12.28Z"
					fill="var(--a)"
				/>
				<path
					d="M7.93 17.62A0.5 0.5 0 0 1 7.93 16.78L11.72 14.28A0.5 0.5 0 0 1 12.28 14.28L16.07 16.78A0.5 0.5 0 0 1 16.07 17.62L12.28 20.12A0.5 0.5 0 0 1 11.72 20.12Z"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "mega",
		names: ["=mega", "megasync"],
		exe: ["megasync"],
		petals: "six",
		colors: ["#ff9a9a", "#d50000"],
		symbol: (
			<path
				d="M3 6.1A0.9 0.9 0 0 1 3.9 5.2L6.2 5.2A0.9 0.9 0 0 1 6.87 5.5L11.78 10.95A0.3 0.3 0 0 0 12.22 10.95L17.13 5.5A0.9 0.9 0 0 1 17.8 5.2L20.1 5.2A0.9 0.9 0 0 1 21 6.1L21 17.9A0.9 0.9 0 0 1 20.1 18.8L18.1 18.8A0.9 0.9 0 0 1 17.2 17.9L17.2 12.06A0.3 0.3 0 0 0 16.68 11.86L12.66 16.19A0.9 0.9 0 0 1 11.34 16.19L7.32 11.86A0.3 0.3 0 0 0 6.8 12.06L6.8 17.9A0.9 0.9 0 0 1 5.9 18.8L3.9 18.8A0.9 0.9 0 0 1 3 17.9Z"
				fill="var(--a)"
			/>
		)
	}
];
