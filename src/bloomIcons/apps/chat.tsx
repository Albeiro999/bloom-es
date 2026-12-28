import type { BloomApp } from "../types";

export const chat: BloomApp[] = [
	{
		id: "whatsapp",
		names: ["whatsapp"],
		exe: ["whatsapp.root"],
		petals: "eight",
		colors: ["#5ff08a", "#12a150"],
		symbol: (
			<>
				<path
					d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3zm-3.1 4.5c.3 0 .6 0 .8.5l.8 1.9c.1.3 0 .6-.2.8l-.7.8c.8 1.5 2 2.6 3.6 3.3l.8-.9c.2-.3.5-.3.8-.2l1.8.9c.4.2.5.4.4.8-.2 1.3-1.3 2.1-2.5 2.1-4.2-.5-7.6-3.9-7.7-7.4 0-1.3.9-2.6 2.2-2.6z"
					fill="var(--a)"
					fillRule="evenodd"
				/>
			</>
		)
	},
	{
		id: "discord",
		names: ["discord"],
		petals: "eight",
		colors: ["#8b95ff", "#4a53e0"],
		symbol: (
			<>
				<path
					d="M18.7 6.2A15 15 0 0 0 15 5l-.5 1a13 13 0 0 0-5 0L9 5a15 15 0 0 0-3.7 1.2C3 9.7 2.4 13 2.7 16.3A15 15 0 0 0 7.2 18.6l1-1.6-1.6-.8.4-.3a10.5 10.5 0 0 0 10 0l.4.3-1.6.8 1 1.6a15 15 0 0 0 4.5-2.3c.4-3.9-.6-7.1-2.6-10.1zM9 14.2c-.9 0-1.6-.8-1.6-1.8S8.1 10.6 9 10.6s1.7.8 1.6 1.8c0 1-.7 1.8-1.6 1.8zm6 0c-.9 0-1.6-.8-1.6-1.8s.7-1.8 1.6-1.8 1.7.8 1.6 1.8c0 1-.7 1.8-1.6 1.8z"
					fill="var(--a)"
					fillRule="evenodd"
				/>
			</>
		)
	},
	{
		id: "telegram",
		names: ["telegram"],
		exe: ["telegram"],
		petals: "five",
		colors: ["#6ad8ff", "#1d8fd6"],
		symbol: (
			<>
				<path
					d="M3.6 11.3 19.4 5.4c.8-.3 1.5.2 1.3 1.1l-2.7 12.7c-.2.9-.8 1.1-1.5.7l-4.1-3-2 2c-.2.2-.4.4-.8.4l.3-4.2 7.6-6.9c.3-.3-.1-.5-.5-.2l-9.4 5.9-4-1.3c-.9-.3-.9-.9.1-1.3z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "messenger",
		names: ["messenger", "facebook messenger"],
		exe: ["messenger"],
		petals: "ten",
		colors: ["#b07bff", "#0a7cff"],
		symbol: (
			<path
				fillRule="evenodd"
				d="M12 2.7C6.6 2.7 2.6 6.6 2.6 11.6C2.6 14.3 3.8 16.6 5.7 18.2V20.5C5.7 21.2 6.4 21.6 7 21.3L9.2 20.1C10.1 20.4 11 20.5 12 20.5C17.4 20.5 21.4 16.6 21.4 11.6C21.4 6.6 17.4 2.7 12 2.7ZM6.2 14L9 9.6C9.6 8.7 10.8 8.5 11.7 9.1L13.7 10.6L16.9 8.6C17.6 8.2 18.3 8.8 17.9 9.5L15.1 13.8C14.5 14.7 13.3 14.9 12.4 14.3L10.4 12.8L7.2 14.9C6.5 15.3 5.8 14.6 6.2 14Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "signal",
		names: ["=signal", "signal messenger"],
		exe: ["signal"],
		petals: "six",
		colors: ["#6f9cff", "#2c5fe0"],
		symbol: (
			<>
				<circle
					cx="12"
					cy="12"
					r="8.55"
					fill="none"
					stroke="var(--b)"
					strokeWidth={1.8}
					strokeLinecap="round"
					strokeDasharray="2.27 3.7"
					strokeDashoffset={1.43}
				/>
				<path
					d="M12 6.3A5.7 5.7 0 1 1 9.4 17.1L6.8 17.8C6.4 17.9 6.1 17.6 6.2 17.2L6.9 14.6A5.7 5.7 0 0 1 12 6.3Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "slack",
		names: ["slack"],
		petals: "seven",
		colors: ["#c08cff", "#4a154b"],
		symbol: (
			<>
				<g transform="rotate(0 12 12)">
					<rect x="7.6" y="2.8" width="3.6" height="8.4" rx="1.8" fill="var(--a)" />
					<circle cx="4.6" cy="9.4" r="1.8" fill="var(--b)" />
				</g>
				<g transform="rotate(90 12 12)">
					<rect x="7.6" y="2.8" width="3.6" height="8.4" rx="1.8" fill="var(--a)" />
					<circle cx="4.6" cy="9.4" r="1.8" fill="var(--b)" />
				</g>
				<g transform="rotate(180 12 12)">
					<rect x="7.6" y="2.8" width="3.6" height="8.4" rx="1.8" fill="var(--a)" />
					<circle cx="4.6" cy="9.4" r="1.8" fill="var(--b)" />
				</g>
				<g transform="rotate(270 12 12)">
					<rect x="7.6" y="2.8" width="3.6" height="8.4" rx="1.8" fill="var(--a)" />
					<circle cx="4.6" cy="9.4" r="1.8" fill="var(--b)" />
				</g>
			</>
		)
	},
	{
		id: "teams",
		names: ["microsoft teams", "=teams"],
		exe: ["ms-teams", "teams"],
		petals: "six",
		colors: ["#9a9bff", "#4f4fd4"],
		symbol: (
			<>
				<rect x="3" y="6" width="11" height="3.2" rx="1.2" fill="var(--a)" />
				<rect x="6.4" y="8.2" width="4" height="10.5" rx="1.2" fill="var(--a)" />
				<circle cx="17.3" cy="8" r="2.7" fill="var(--b)" />
				<path d="M13.8 19.5c0-2.9 1.5-4.9 3.5-4.9s3.5 2 3.5 4.9z" fill="var(--b)" />
			</>
		)
	},
	{
		id: "zoom",
		names: ["zoom"],
		exe: ["zoom"],
		petals: "five",
		colors: ["#7cbcff", "#1d6fe0"],
		symbol: (
			<>
				<rect x="3" y="6.5" width="12.5" height="11" rx="3" fill="var(--a)" />
				<path d="M16.2 10.3 21 7.4v9.2l-4.8-2.9z" fill="var(--b)" />
			</>
		)
	},
	{
		id: "skype",
		names: ["skype"],
		exe: ["skype"],
		petals: "seven",
		colors: ["#62cfff", "#0d7fd0"],
		symbol: (
			<>
				<path
					d="M16.6 8.4c-.6-1.4-2-2.2-4.3-2.2-2.8 0-4.4 1.2-4.4 3.1 0 4.4 9.2 2.4 9.2 6.9 0 1.9-1.8 3.2-4.7 3.2-2.6 0-4.4-1-5-2.7"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.6}
					strokeLinecap="round"
				/>
			</>
		)
	},
	{
		id: "google-meet",
		names: ["google meet"],
		petals: "clover",
		colors: ["#7fe3c6", "#12806a"],
		symbol: (
			<>
				<rect
					x="3.5"
					y="7"
					width="11"
					height="10"
					rx="2.6"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.2}
				/>
				<path d="M14.8 10.6 20 7.6v8.8l-5.2-3z" fill="var(--a)" />
			</>
		)
	},
	{
		id: "gmail",
		names: ["gmail"],
		petals: "clover",
		colors: ["#ff8a80", "#c5221f"],
		symbol: (
			<>
				<path
					d="M3 9.6L7.2 12.8V19.6H4.8A1.8 1.8 0 0 1 3 17.8ZM21 9.6L16.8 12.8V19.6H19.2A1.8 1.8 0 0 0 21 17.8Z"
					fill="var(--b)"
				/>
				<path
					d="M3 7.2C3 4.8 5.6 3.8 7.4 5.2L12 8.7L16.6 5.2C18.4 3.8 21 4.8 21 7.2V9.6L12 16.4L3 9.6Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "outlook",
		names: ["outlook", "microsoft outlook"],
		exe: ["olk", "outlook"],
		petals: "six",
		colors: ["#6fb4ff", "#0f4fb8"],
		symbol: (
			<>
				<path
					d="M9.4 3.4H18.9A2.6 2.6 0 0 1 21.5 6V14.8A2.6 2.6 0 0 1 18.9 17.4H15.3A7.3 7.3 0 0 0 6.8 7.6V6A2.6 2.6 0 0 1 9.4 3.4Z"
					fill="var(--b)"
				/>
				<path
					d="M9.4 6L15 9.4L19.2 6.2"
					fill="none"
					stroke="var(--a)"
					strokeWidth={1.6}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<circle cx="8.2" cy="14.8" r="4.2" fill="none" stroke="var(--a)" strokeWidth={3.1} />
			</>
		)
	},
	{
		id: "thunderbird",
		names: ["thunderbird"],
		exe: ["thunderbird"],
		petals: "sun",
		colors: ["#8cc0ff", "#1d4ea8"],
		symbol: (
			<>
				<rect x="2.7" y="12.9" width="9.9" height="7.4" rx="1.6" fill="var(--b)" />
				<path
					d="M4.6 14.9L7.65 17.19L10.7 14.9"
					fill="none"
					stroke="var(--a)"
					strokeWidth={1.5}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					fillRule="evenodd"
					d="M2.5 8.3L5 6.4C5.7 4 7.8 2.5 10.2 2.5C12.6 2.5 14.4 3.6 15.4 5.2C18.8 6 21.3 8.6 21.5 12C20.8 11.5 20 11.2 19.2 11.1C20.6 13.4 20.8 15.9 20 18.2C19.5 17.4 18.8 16.8 18 16.4C17.6 19 15.4 21 12.4 21.5C13.9 19.6 14.6 17.6 14.4 15.6C14.2 13 12.2 11.4 9.6 11C7.4 10.7 5.6 10 4.9 9ZM8.35 6.5a1.05 1.05 0 1 0 2.1 0a1.05 1.05 0 1 0 -2.1 0Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "mail",
		names: ["=mail", "=correo", "correo de windows", "windows mail"],
		petals: "clover",
		colors: ["#8ec5ff", "#2a6fd0"],
		symbol: (
			<>
				<path
					d="M10.6 3.6A2.4 2.4 0 0 1 13.4 3.6L20.2 8.6C20.8 9.1 21 9.6 21 10.4V16H3V10.4C3 9.6 3.2 9.1 3.8 8.6Z"
					fill="var(--b)"
				/>
				<path
					d="M3 10.4L10.7 15.6A2.3 2.3 0 0 0 13.3 15.6L21 10.4V18.2A2.6 2.6 0 0 1 18.4 20.8H5.6A2.6 2.6 0 0 1 3 18.2Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "instagram",
		names: ["instagram"],
		exe: ["instagram"],
		petals: "seven",
		colors: ["#ffd27a", "#f77737", "#e1306c", "#833ab4"],
		symbol: (
			<>
				<rect
					x="3.5"
					y="3.5"
					width="17"
					height="17"
					rx="5"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.2}
				/>
				<circle cx="12" cy="12" r="4" fill="none" stroke="var(--a)" strokeWidth={2.2} />
				<circle cx="17.2" cy="6.8" r="1.3" fill="var(--a)" />
			</>
		)
	},
	{
		id: "facebook",
		names: ["facebook"],
		exe: ["facebook"],
		petals: "six",
		colors: ["#5aa7ff", "#1464d8"],
		symbol: (
			<path
				d="M9.7 21.3V14.4H7V10.8H9.7V8.6C9.7 5 11.7 2.7 15.3 2.7C16.4 2.7 17.2 2.8 17.7 2.9V6.2H15.9C14.4 6.2 13.7 7 13.7 8.4V10.8H17.2L16.6 14.4H13.7V21.3Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "x",
		names: ["=x", "twitter"],
		petals: "seven",
		colors: ["#8d95a5", "#2a2e37"],
		symbol: (
			<>
				<path d="M3.8 3.8h4.5l12 16.4h-4.5z" fill="var(--a)" />
				<path d="M20.2 3.8 4 20.2" stroke="var(--a)" strokeWidth={1.9} />
			</>
		)
	},
	{
		id: "threads",
		names: ["=threads", "meta threads"],
		petals: "eight",
		colors: ["#9a9396", "#2c2829"],
		symbol: (
			<path
				d="M19.6 8.4C18.7 5.2 16.1 3.6 12.2 3.6C7 3.6 4.2 6.9 4.2 12C4.2 17.1 7 20.4 12.2 20.4C16.6 20.4 19.8 18.2 19.8 15.1C19.8 12.3 16.9 10.9 13 10.9C10 10.9 8.3 12.2 8.3 14C8.3 15.6 9.7 16.7 11.6 16.7C14.2 16.7 15.7 14.9 15.7 12C15.7 9.1 14.4 7.5 12.1 7.5C10.5 7.5 9.4 8.1 8.7 9.2"
				fill="none"
				stroke="var(--a)"
				strokeWidth={2.1}
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		)
	},
	{
		id: "reddit",
		names: ["reddit"],
		exe: ["reddit"],
		petals: "six",
		colors: ["#ffb37a", "#ff4500"],
		symbol: (
			<>
				<path
					d="M12.4 8.4L13.4 4.6L16.4 5.2"
					fill="none"
					stroke="var(--a)"
					strokeWidth={1.8}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<circle cx="17.4" cy="5.2" r="1.8" fill="var(--a)" />
				<circle cx="4.8" cy="12" r="2.3" fill="var(--b)" />
				<circle cx="19.2" cy="12" r="2.3" fill="var(--b)" />
				<path
					fillRule="evenodd"
					d="M4 14.4a8 6.4 0 1 0 16 0a8 6.4 0 1 0 -16 0ZM7.3 13.4a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0ZM13.7 13.4a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0ZM8.6 16.9C9.6 16.6 10.8 17 12 17C13.2 17 14.4 16.6 15.4 16.9C15 18.4 13.6 19.2 12 19.2C10.4 19.2 9 18.4 8.6 16.9Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "tiktok",
		names: ["tiktok"],
		exe: ["tiktok"],
		petals: "clover",
		colors: ["#8d95a5", "#2a2e37"],
		symbol: (
			<>
				<path
					d="M13.2 3.6h3.1c.3 2.6 2.1 4.4 4.8 4.6v3.1c-1.7 0-3.3-.5-4.6-1.3v6.4a4.8 4.8 0 1 1-4.8-4.8c.3 0 .6 0 .9.1v3.2a1.8 1.8 0 1 0 .9 1.5z"
					fill="var(--b)"
					transform="translate(-1 1)"
				/>
				<path
					d="M13.2 3.6h3.1c.3 2.6 2.1 4.4 4.8 4.6v3.1c-1.7 0-3.3-.5-4.6-1.3v6.4a4.8 4.8 0 1 1-4.8-4.8c.3 0 .6 0 .9.1v3.2a1.8 1.8 0 1 0 .9 1.5z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "linkedin",
		names: ["linkedin"],
		exe: ["linkedin"],
		petals: "clover",
		colors: ["#5fb2ff", "#0a66c2"],
		symbol: (
			<>
				<circle cx="6.8" cy="6.6" r="1.9" fill="var(--a)" />
				<rect x="5" y="9.6" width="3.6" height="9.6" rx="0.6" fill="var(--a)" />
				<path
					d="M11 9.6h3.4v1.4c.5-.9 1.7-1.7 3.5-1.7 3.2 0 3.9 2 3.9 4.8v5.1h-3.6v-4.6c0-1.2 0-2.7-1.6-2.7s-1.9 1.3-1.9 2.6v4.7H11z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "pinterest",
		names: ["pinterest"],
		exe: ["pinterest"],
		petals: "sun",
		colors: ["#ff8a8a", "#e60023"],
		symbol: (
			<>
				<path
					d="M12.3 3.5c-4.6 0-7 3.1-7 5.8 0 1.6.6 3 1.9 3.5.2.1.4 0 .5-.2l.2-.8c.1-.2 0-.3-.1-.5-.4-.5-.6-1.1-.6-2 0-2.6 1.9-4.9 5-4.9 2.7 0 4.2 1.7 4.2 3.9 0 2.9-1.3 5.4-3.2 5.4-1.1 0-1.9-.9-1.6-2.1.3-1.4 1-2.9 1-3.9 0-.9-.5-1.7-1.5-1.7-1.2 0-2.1 1.2-2.1 2.9 0 1.1.4 1.8.4 1.8l-1.6 6.8c-.5 2.1-.1 4.6 0 4.9 0 .1.2.2.2.1.1-.1 1.3-1.6 1.7-3.1l.7-2.7c.3.6 1.3 1.2 2.4 1.2 3.2 0 5.3-2.9 5.3-6.8 0-3-2.5-5.7-6.3-5.7z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "snapchat",
		names: ["snapchat"],
		exe: ["snapchat"],
		petals: "sun",
		colors: ["#fff7a0", "#ffd21f"],
		ink: "#3d2c00",
		symbol: (
			<path
				d="M12 2.8C15.5 2.8 17.4 5.2 17.4 8.6C17.4 9.4 17.4 9.9 17.6 10.2C18.2 10.6 18.9 9.8 19.6 10.2C20.5 10.8 20.1 11.9 19.2 12.3C18.4 12.7 17.8 13 17.9 13.7C18.2 15.4 19.4 16.7 20.9 17.1C21.7 17.4 21.6 18.4 20.8 18.6C19.8 18.9 19 18.9 18.7 19.5C18.4 20.1 18.1 20.4 17.4 20.3C16.2 20.1 15.4 20.3 14.6 20.8C13.8 21.3 13 21.5 12 21.5C11 21.5 10.2 21.3 9.4 20.8C8.6 20.3 7.8 20.1 6.6 20.3C5.9 20.4 5.6 20.1 5.3 19.5C5 18.9 4.2 18.9 3.2 18.6C2.4 18.4 2.3 17.4 3.1 17.1C4.6 16.7 5.8 15.4 6.1 13.7C6.2 13 5.6 12.7 4.8 12.3C3.9 11.9 3.5 10.8 4.4 10.2C5.1 9.8 5.8 10.6 6.4 10.2C6.6 9.9 6.6 9.4 6.6 8.6C6.6 5.2 8.5 2.8 12 2.8Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "bluesky",
		names: ["bluesky", "blue sky"],
		exe: ["bluesky"],
		petals: "six",
		colors: ["#8fd0ff", "#0a7bff"],
		symbol: (
			<path
				d="M12 10.8C13.2 8.2 16 4.8 18.6 4C20.7 3.4 21.5 4.6 21.4 6.6C21.3 8.6 20.9 11.2 20.2 12.3C19.2 13.7 17.4 14 15.4 13.7C18.4 14.4 19.8 16 18.3 18C16.4 20.6 14.4 20.6 13.2 18.2C12.6 17 12.2 15.8 12 15C11.8 15.8 11.4 17 10.8 18.2C9.6 20.6 7.6 20.6 5.7 18C4.2 16 5.6 14.4 8.6 13.7C6.6 14 4.8 13.7 3.8 12.3C3.1 11.2 2.7 8.6 2.6 6.6C2.5 4.6 3.3 3.4 5.4 4C8 4.8 10.8 8.2 12 10.8Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "wechat",
		names: ["wechat", "weixin"],
		exe: ["wechat", "weixin"],
		petals: "six",
		colors: ["#8ef59c", "#1aad19"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M16.1 10.2C19.1 10.2 21.5 12.3 21.5 14.9C21.5 16.4 20.7 17.7 19.5 18.5L20 20.4L17.8 19.4C17.3 19.6 16.7 19.6 16.1 19.6C13.1 19.6 10.7 17.5 10.7 14.9C10.7 12.3 13.1 10.2 16.1 10.2ZM13.85 14.9a0.85 0.85 0 1 0 1.7 0a0.85 0.85 0 1 0 -1.7 0ZM17.35 14.9a0.85 0.85 0 1 0 1.7 0a0.85 0.85 0 1 0 -1.7 0Z"
					fill="var(--b)"
				/>
				<path
					fillRule="evenodd"
					d="M9 3.5C12.6 3.5 15.5 6 15.5 9.1C15.5 12.2 12.6 14.7 9 14.7C8.2 14.7 7.5 14.6 6.8 14.4L4.3 15.7L5 13.4C3.5 12.4 2.5 10.8 2.5 9.1C2.5 6 5.4 3.5 9 3.5ZM5.75 8a1.05 1.05 0 1 0 2.1 0a1.05 1.05 0 1 0 -2.1 0ZM10.15 8a1.05 1.05 0 1 0 2.1 0a1.05 1.05 0 1 0 -2.1 0Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "line",
		names: ["=line"],
		exe: ["line"],
		petals: "seven",
		colors: ["#5fdb7e", "#00993f"],
		symbol: (
			<path
				fillRule="evenodd"
				d="M12 3.2C17.3 3.2 21.5 6.5 21.5 10.7C21.5 13.2 19.6 15.3 17.4 17C15.4 18.5 13.4 19.9 11.9 20.7C11 21.2 10.5 20.9 10.6 20L10.8 18.6C10.9 18 10.6 17.9 10.1 17.8C5.7 17.2 2.5 14.3 2.5 10.7C2.5 6.5 6.7 3.2 12 3.2ZM8.4 9.3C10.4 11.1 13.6 11.1 15.6 9.3A1.15 1.15 0 0 1 17.1 11C14.2 13.6 9.8 13.6 6.9 11A1.15 1.15 0 0 1 8.4 9.3Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "viber",
		names: ["viber"],
		exe: ["viber"],
		petals: "ten",
		colors: ["#b9a4ff", "#6f55e8"],
		symbol: (
			<>
				<path
					d="M5.5 6.9C6 6.3 6.9 6.4 7.4 7L9.3 9.7C9.6 10.2 9.6 10.9 9.1 11.3L7.9 12.4C8.7 14.2 10.2 15.7 12 16.4L13.1 15.3C13.5 14.8 14.2 14.7 14.7 15L17.4 16.8C18.1 17.3 18.2 18.1 17.6 18.7L16.1 20.4C15.3 21.3 14.1 21.5 13 21C8.6 19.3 5 15.7 3.3 11.3C2.8 10.2 3.1 9.1 3.9 8.3Z"
					fill="var(--a)"
				/>
				<path
					d="M12.4 7.8A4.6 4.6 0 0 1 16.2 11.6M12.4 3.9A8.4 8.4 0 0 1 20.1 11.6"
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
		id: "element",
		names: ["=element", "element messenger"],
		exe: ["element"],
		petals: "eight",
		colors: ["#7ef0c8", "#0a8f6a"],
		symbol: (
			<>
				<path
					d="M8.7 4A6.5 6.5 0 0 1 15.2 10.5"
					fill="none"
					stroke="var(--a)"
					strokeWidth={3}
					strokeLinecap="round"
				/>
				<path
					d="M20 8.7A6.5 6.5 0 0 1 13.5 15.2"
					fill="none"
					stroke="var(--a)"
					strokeWidth={3}
					strokeLinecap="round"
				/>
				<path
					d="M15.3 20A6.5 6.5 0 0 1 8.8 13.5"
					fill="none"
					stroke="var(--a)"
					strokeWidth={3}
					strokeLinecap="round"
				/>
				<path
					d="M4 15.3A6.5 6.5 0 0 1 10.5 8.8"
					fill="none"
					stroke="var(--a)"
					strokeWidth={3}
					strokeLinecap="round"
				/>
			</>
		)
	},
	{
		id: "webex",
		names: ["webex", "cisco webex"],
		exe: ["webex"],
		petals: "five",
		colors: ["#63e0c0", "#0a7f86", "#1c5fae"],
		symbol: (
			<>
				<path
					d="M12.48 17.27A5 5 0 1 1 14.21 13.18"
					fill="none"
					stroke="var(--a)"
					strokeWidth={3.1}
				/>
				<path
					d="M11.52 6.73A5 5 0 1 1 9.79 10.82"
					fill="none"
					stroke="var(--b)"
					strokeWidth={3.1}
				/>
			</>
		)
	},
	{
		id: "guilded",
		names: ["guilded"],
		exe: ["guilded"],
		petals: "seven",
		colors: ["#ffdc6b", "#f0ac00"],
		ink: "#3b2a00",
		symbol: (
			<path
				d="M3.6 4.6H20.8C20.6 7 20.2 9.2 19.6 11H11.8C12 12.4 12.6 13.8 13.4 15L16.8 14.8C15.6 17.4 14 19.4 12 21.2C6.6 17.4 4 11.8 3.6 4.6Z"
				fill="var(--a)"
				stroke="var(--a)"
				strokeWidth={0.8}
				strokeLinejoin="round"
			/>
		)
	}
];
