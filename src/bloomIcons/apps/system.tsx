import type { BloomApp } from "../types";

export const system: BloomApp[] = [
	{
		id: "explorer",
		names: ["explorador de archivos", "file explorer", "explorer"],
		petals: "six",
		colors: ["#ffd35c", "#ee960a"],
		symbol: (
			<>
				<path
					d="M2.800 6.700A2.200 2.200 0 0 1 5 4.500H8.700C9.300 4.500 9.900 4.700 10.300 5.200L11.600 6.500C12 6.900 12.400 7.100 12.900 7.100H19A2.200 2.200 0 0 1 21.200 9.300V11.500H2.800Z"
					fill="var(--b)"
				/>
				<path
					d="M2.800 11.400A2 2 0 0 1 4.800 9.400H19.200A2 2 0 0 1 21.200 11.400V17.300A2.200 2.200 0 0 1 19 19.500H5A2.200 2.200 0 0 1 2.800 17.300Z"
					fill="var(--a)"
				/>
				<path
					d="M6.700 19.500V17A1.900 1.900 0 0 1 8.600 15.100H15.400A1.900 1.900 0 0 1 17.300 17V19.500Z"
					fill="var(--b)"
				/>
				<path
					d="M10.200 17.400H13.800"
					fill="none"
					stroke="var(--a)"
					strokeWidth={1.5}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "notepad",
		names: ["bloc de notas", "notepad"],
		petals: "clover",
		colors: ["#7fd8f0", "#2a93b8"],
		symbol: (
			<>
				<path
					d="M6.500 5.500h11A1.500 1.500 0 0 1 19 7v11.500a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a1.500 1.500 0 0 1 1.500-1.500zm2 4.300a.9.900 0 0 0 0 1.800h7a.9.900 0 0 0 0-1.800zm0 3.600a.9.900 0 0 0 0 1.800h7a.9.900 0 0 0 0-1.800zm0 3.600a.9.900 0 0 0 0 1.800h4a.9.900 0 0 0 0-1.800z"
					fill="var(--a)"
					fillRule="evenodd"
				/>
				<path
					d="M8.500 3.200v3.200M12 3.200v3.200M15.500 3.200v3.200"
					fill="none"
					stroke="var(--b)"
					strokeWidth={1.7}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "settings",
		names: ["=configuracion", "=settings", "configuracion de windows", "windows settings"],
		exe: ["systemsettings"],
		petals: "ten",
		colors: ["#9fb0c8", "#4d5f7c"],
		symbol: (
			<path
				fillRule="evenodd"
				d="M10.09 5.22A0.7 0.7 0 0 0 10.52 4.67L10.69 3.29A0.7 0.7 0 0 1 11.39 2.68L12.61 2.68A0.7 0.7 0 0 1 13.31 3.29L13.48 4.67A0.7 0.7 0 0 0 13.91 5.22L15.44 5.86A0.7 0.7 0 0 0 16.14 5.76L17.24 4.92A0.7 0.7 0 0 1 18.16 4.98L19.02 5.84A0.7 0.7 0 0 1 19.08 6.76L18.24 7.86A0.7 0.7 0 0 0 18.14 8.56L18.78 10.09A0.7 0.7 0 0 0 19.33 10.52L20.71 10.69A0.7 0.7 0 0 1 21.32 11.39L21.32 12.61A0.7 0.7 0 0 1 20.71 13.31L19.33 13.48A0.7 0.7 0 0 0 18.78 13.91L18.14 15.44A0.7 0.7 0 0 0 18.24 16.14L19.08 17.24A0.7 0.7 0 0 1 19.02 18.16L18.16 19.02A0.7 0.7 0 0 1 17.24 19.08L16.14 18.24A0.7 0.7 0 0 0 15.44 18.14L13.91 18.78A0.7 0.7 0 0 0 13.48 19.33L13.31 20.71A0.7 0.7 0 0 1 12.61 21.32L11.39 21.32A0.7 0.7 0 0 1 10.69 20.71L10.52 19.33A0.7 0.7 0 0 0 10.09 18.78L8.56 18.14A0.7 0.7 0 0 0 7.86 18.24L6.76 19.08A0.7 0.7 0 0 1 5.84 19.02L4.98 18.16A0.7 0.7 0 0 1 4.92 17.24L5.76 16.14A0.7 0.7 0 0 0 5.86 15.44L5.22 13.91A0.7 0.7 0 0 0 4.67 13.48L3.29 13.31A0.7 0.7 0 0 1 2.68 12.61L2.68 11.39A0.7 0.7 0 0 1 3.29 10.69L4.67 10.52A0.7 0.7 0 0 0 5.22 10.09L5.86 8.56A0.7 0.7 0 0 0 5.76 7.86L4.92 6.76A0.7 0.7 0 0 1 4.98 5.84L5.84 4.98A0.7 0.7 0 0 1 6.76 4.92L7.86 5.76A0.7 0.7 0 0 0 8.56 5.86ZM8.9 12a3.1 3.1 0 1 0 6.2 0a3.1 3.1 0 1 0 -6.2 0Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "bloom-settings",
		names: ["ajustes de bloom", "bloom settings"],
		petals: "ten",
		colors: ["#c4b5ff", "#6a4ae0"],
		symbol: (
			<>
				<path
					d="M3.400 6.300H20.600M3.400 12H20.600M3.400 17.700H20.600"
					fill="none"
					stroke="var(--b)"
					strokeWidth={2.3}
					strokeLinecap="round"
				/>
				<circle cx="15.6" cy="6.3" r="2.9" fill="var(--a)" />
				<circle cx="8.4" cy="12" r="2.9" fill="var(--a)" />
				<circle cx="15.6" cy="17.7" r="2.9" fill="var(--a)" />
			</>
		)
	},
	{
		id: "terminal",
		names: ["windows terminal", "terminal de windows", "=terminal"],
		petals: "seven",
		colors: ["#6c7685", "#2b3340"],
		symbol: (
			<>
				<rect
					x="3.500"
					y="5"
					width="17"
					height="14"
					rx="2.400"
					fill="none"
					stroke="var(--a)"
					strokeWidth={1.9}
				/>
				<path
					d="M7.200 9.800l2.600 2.200-2.600 2.200"
					fill="none"
					stroke="var(--a)"
					strokeWidth={1.9}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M12 14.600h4"
					fill="none"
					stroke="var(--b)"
					strokeWidth={1.9}
					strokeLinecap="round"
				/>
			</>
		)
	},
	{
		id: "powershell",
		names: ["windows powershell", "powershell", "pwsh"],
		petals: "five",
		colors: ["#6cb8f5", "#1b5fb8"],
		symbol: (
			<>
				<path
					d="M4.500 6.500l6 5.500-6 5.500"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.6}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M12.500 17.500h7"
					fill="none"
					stroke="var(--b)"
					strokeWidth={2.6}
					strokeLinecap="round"
				/>
			</>
		)
	},
	{
		id: "cmd",
		names: ["simbolo del sistema", "command prompt", "=cmd"],
		petals: "clover",
		colors: ["#8d95a5", "#2a2e37"],
		symbol: (
			<>
				<rect
					x="3.500"
					y="5"
					width="17"
					height="14"
					rx="2.200"
					fill="none"
					stroke="var(--a)"
					strokeWidth={1.9}
				/>
				<path
					d="M3.500 7.200a2.200 2.200 0 0 1 2.200-2.200h12.600a2.200 2.200 0 0 1 2.200 2.200V8.200H3.500z"
					fill="var(--a)"
				/>
				<path
					d="M10.400 12.600a2.400 2.400 0 1 0 0 3.200"
					fill="none"
					stroke="var(--a)"
					strokeWidth={1.9}
					strokeLinecap="round"
				/>
				<path
					d="M13.200 15.800h4"
					fill="none"
					stroke="var(--b)"
					strokeWidth={1.9}
					strokeLinecap="round"
				/>
			</>
		)
	},
	{
		id: "taskmgr",
		names: ["administrador de tareas", "task manager", "taskmgr"],
		petals: "eight",
		colors: ["#7fd4ff", "#0a5cb0"],
		symbol: (
			<>
				<path
					d="M2.5 13.8C5.2 13.8 5.7 7.8 7.9 7.8C10.1 7.8 10 13.6 12.1 13.6C14.2 13.6 14.1 6.2 16.4 6.2C18.5 6.2 18.8 12 21.5 12V17.6A2.4 2.4 0 0 1 19.1 20H4.9A2.4 2.4 0 0 1 2.5 17.6Z"
					fill="var(--b)"
				/>
				<path
					d="M3.7 12.6C5.2 12.6 5.7 6.6 7.9 6.6C10.1 6.6 10 12.4 12.1 12.4C14.2 12.4 14.1 5 16.4 5C18.5 5 18.8 10.8 20.3 10.8"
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
		id: "regedit",
		names: ["editor del registro", "registry editor", "regedit"],
		petals: "six",
		colors: ["#a7b8e8", "#4657a8"],
		symbol: (
			<>
				<path
					d="M9.78 6.06A0.25 0.25 0 0 1 10.03 6.06L15.7 9.33A0.25 0.25 0 0 1 15.7 9.77L13.53 11.02A0.25 0.25 0 0 1 13.28 11.02L10.03 9.14A0.25 0.25 0 0 0 9.78 9.14L6.52 11.02A0.25 0.25 0 0 1 6.27 11.02L4.1 9.77A0.25 0.25 0 0 1 4.1 9.33ZM9.78 14.16A0.25 0.25 0 0 1 10.03 14.16L12.19 15.41A0.25 0.25 0 0 1 12.19 15.84L10.03 17.09A0.25 0.25 0 0 1 9.78 17.09L7.61 15.84A0.25 0.25 0 0 1 7.61 15.41ZM17.77 2.91A0.25 0.25 0 0 1 18.02 2.91L20.19 4.16A0.25 0.25 0 0 1 20.19 4.59L18.02 5.84A0.25 0.25 0 0 1 17.77 5.84L15.61 4.59A0.25 0.25 0 0 1 15.61 4.16ZM16.49 10.71A0.25 0.25 0 0 0 16.12 10.49L13.95 11.75A0.25 0.25 0 0 0 13.83 11.96L13.83 15.72A0.25 0.25 0 0 1 13.7 15.94L10.45 17.82A0.25 0.25 0 0 0 10.32 18.04L10.32 20.54A0.25 0.25 0 0 0 10.7 20.76L16.37 17.48A0.25 0.25 0 0 0 16.49 17.26ZM9.48 13.21A0.25 0.25 0 0 1 9.36 13.43L7.19 14.68A0.25 0.25 0 0 1 6.81 14.46L6.81 11.96A0.25 0.25 0 0 1 6.94 11.75L9.11 10.49A0.25 0.25 0 0 1 9.48 10.71ZM20.99 5.54A0.25 0.25 0 0 0 20.61 5.32L18.45 6.57A0.25 0.25 0 0 0 18.32 6.79L18.32 9.29A0.25 0.25 0 0 0 18.7 9.51L20.86 8.25A0.25 0.25 0 0 0 20.99 8.04Z"
					fill="var(--a)"
				/>
				<path
					d="M3.31 10.71A0.25 0.25 0 0 1 3.68 10.49L5.85 11.75A0.25 0.25 0 0 1 5.97 11.96L5.97 15.72A0.25 0.25 0 0 0 6.1 15.94L9.36 17.82A0.25 0.25 0 0 1 9.48 18.04L9.48 20.54A0.25 0.25 0 0 1 9.11 20.76L3.43 17.48A0.25 0.25 0 0 1 3.31 17.26ZM10.32 13.21A0.25 0.25 0 0 0 10.45 13.43L12.61 14.68A0.25 0.25 0 0 0 12.99 14.46L12.99 11.96A0.25 0.25 0 0 0 12.86 11.75L10.7 10.49A0.25 0.25 0 0 0 10.32 10.71ZM14.81 5.54A0.25 0.25 0 0 1 15.19 5.32L17.35 6.57A0.25 0.25 0 0 1 17.48 6.79L17.48 9.29A0.25 0.25 0 0 1 17.1 9.51L14.94 8.25A0.25 0.25 0 0 1 14.81 8.04Z"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "control-panel",
		names: ["panel de control", "control panel"],
		petals: "daisy",
		colors: ["#8fdcff", "#1778c8"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M5 4.2H19A2.4 2.4 0 0 1 21.4 6.6V17.4A2.4 2.4 0 0 1 19 19.8H5A2.4 2.4 0 0 1 2.6 17.4V6.6A2.4 2.4 0 0 1 5 4.2ZM4.9 10a3.3 3.3 0 1 0 6.6 0a3.3 3.3 0 1 0 -6.6 0ZM14.65 6.9H17.85A1.05 1.05 0 0 1 18.9 7.95V7.95A1.05 1.05 0 0 1 17.85 9H14.65A1.05 1.05 0 0 1 13.6 7.95V7.95A1.05 1.05 0 0 1 14.65 6.9ZM14.65 10.9H17.85A1.05 1.05 0 0 1 18.9 11.95V11.95A1.05 1.05 0 0 1 17.85 13H14.65A1.05 1.05 0 0 1 13.6 11.95V11.95A1.05 1.05 0 0 1 14.65 10.9ZM5.85 15.3H17.95A0.95 0.95 0 0 1 18.9 16.25V16.25A0.95 0.95 0 0 1 17.95 17.2H5.85A0.95 0.95 0 0 1 4.9 16.25V16.25A0.95 0.95 0 0 1 5.85 15.3Z"
					fill="var(--a)"
				/>
				<path d="M8.9 9.3L8.9 6A3.3 3.3 0 0 1 12.2 9.3Z" fill="var(--b)" />
				<circle cx="9.6" cy="16.25" r="1.75" fill="var(--b)" />
			</>
		)
	},
	{
		id: "calc",
		names: ["calculadora", "calculator", "=calc"],
		petals: "seven",
		colors: ["#b4bfd0", "#5b6880"],
		symbol: (
			<path
				fillRule="evenodd"
				d="M4 5.6A2.9 2.9 0 0 1 6.9 2.7L17.1 2.7A2.9 2.9 0 0 1 20 5.6L20 18.4A2.9 2.9 0 0 1 17.1 21.3L6.9 21.3A2.9 2.9 0 0 1 4 18.4ZM6.7 6.3A1 1 0 0 1 7.7 5.3L16.3 5.3A1 1 0 0 1 17.3 6.3L17.3 7.8A1 1 0 0 1 16.3 8.8L7.7 8.8A1 1 0 0 1 6.7 7.8ZM6.7 11.7A0.7 0.7 0 0 1 7.4 11L8.5 11A0.7 0.7 0 0 1 9.2 11.7L9.2 12.4A0.7 0.7 0 0 1 8.5 13.1L7.4 13.1A0.7 0.7 0 0 1 6.7 12.4ZM6.7 14.9A0.7 0.7 0 0 1 7.4 14.2L8.5 14.2A0.7 0.7 0 0 1 9.2 14.9L9.2 15.6A0.7 0.7 0 0 1 8.5 16.3L7.4 16.3A0.7 0.7 0 0 1 6.7 15.6ZM10.75 11.7A0.7 0.7 0 0 1 11.45 11L12.55 11A0.7 0.7 0 0 1 13.25 11.7L13.25 12.4A0.7 0.7 0 0 1 12.55 13.1L11.45 13.1A0.7 0.7 0 0 1 10.75 12.4ZM10.75 14.9A0.7 0.7 0 0 1 11.45 14.2L12.55 14.2A0.7 0.7 0 0 1 13.25 14.9L13.25 15.6A0.7 0.7 0 0 1 12.55 16.3L11.45 16.3A0.7 0.7 0 0 1 10.75 15.6ZM6.7 17.8A0.7 0.7 0 0 1 7.4 17.1L12.55 17.1A0.7 0.7 0 0 1 13.25 17.8L13.25 18.4A0.7 0.7 0 0 1 12.55 19.1L7.4 19.1A0.7 0.7 0 0 1 6.7 18.4ZM14.8 11.7A0.7 0.7 0 0 1 15.5 11L16.6 11A0.7 0.7 0 0 1 17.3 11.7L17.3 12.4A0.7 0.7 0 0 1 16.6 13.1L15.5 13.1A0.7 0.7 0 0 1 14.8 12.4ZM14.8 14.9A0.7 0.7 0 0 1 15.5 14.2L16.6 14.2A0.7 0.7 0 0 1 17.3 14.9L17.3 18.4A0.7 0.7 0 0 1 16.6 19.1L15.5 19.1A0.7 0.7 0 0 1 14.8 18.4Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "paint",
		names: ["=paint", "mspaint", "paint 3d", "pintura de windows"],
		petals: "daisy",
		colors: ["#ffb3c7", "#e0557a"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					fill="var(--a)"
					d="M12 3.400c-4.900 0-8.600 3.600-8.600 8 0 3.500 2.600 5.600 5.100 5.600h1.400c1 0 1.500 1 1 1.900-.5 1-.1 2.100 1.100 2.100 4.500 0 7.600-3.400 7.600-7.800C18.600 7.200 15.700 3.400 12 3.400zM6.800 9a1.200 1.200 0 1 0 2.400 0 1.200 1.200 0 1 0-2.400 0zm3.800-2.200a1.200 1.200 0 1 0 2.400 0 1.200 1.200 0 1 0-2.400 0zM14.600 9a1.200 1.200 0 1 0 2.400 0 1.200 1.200 0 1 0-2.400 0zM6 13.500a1.200 1.200 0 1 0 2.400 0 1.200 1.200 0 1 0-2.400 0z"
				/>
			</>
		)
	},
	{
		id: "snipping-tool",
		names: ["=recortes", "herramienta recortes", "snipping tool", "herramienta de recortes"],
		exe: ["snippingtool"],
		petals: "five",
		colors: ["#c6b2ff", "#7650d9"],
		symbol: (
			<>
				<circle cx="7.200" cy="17.200" r="2.600" fill="none" stroke="var(--a)" strokeWidth={2} />
				<circle cx="16.800" cy="17.200" r="2.600" fill="none" stroke="var(--a)" strokeWidth={2} />
				<path
					d="M8.800 14.500L16.200 4.800"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2}
					strokeLinecap="round"
				/>
				<path
					d="M15.200 14.500L7.800 4.800"
					fill="none"
					stroke="var(--b)"
					strokeWidth={2}
					strokeLinecap="round"
				/>
			</>
		)
	},
	{
		id: "photos",
		names: ["=fotos", "=photos", "microsoft photos", "fotos de windows"],
		petals: "seven",
		colors: ["#7ceaf0", "#12859c"],
		symbol: (
			<>
				<path
					d="M9.6 2.8H18.4A2.8 2.8 0 0 1 21.2 5.6V14.4A2.8 2.8 0 0 1 18.7 17.2V8.1A2.8 2.8 0 0 0 15.9 5.3H6.8A2.8 2.8 0 0 1 9.6 2.8Z"
					fill="var(--b)"
				/>
				<path
					fillRule="evenodd"
					d="M5.6 6.6H14.6A2.8 2.8 0 0 1 17.4 9.4V18.4A2.8 2.8 0 0 1 14.6 21.2H5.6A2.8 2.8 0 0 1 2.8 18.4V9.4A2.8 2.8 0 0 1 5.6 6.6ZM11.8 10.7a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0 -2.8 0ZM3.6 18.9L8.6 13.4A2 2 0 0 1 11.5 13.4L16.6 18.9A2.8 2.8 0 0 1 14.6 19.8H5.6A2.8 2.8 0 0 1 3.6 18.9Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "camera",
		names: ["=camara", "=camera", "camara de windows", "windows camera"],
		petals: "eight",
		colors: ["#8ea3b8", "#3f5063"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					fill="var(--a)"
					d="M8 6.500l1.400-2.200h5.200L16 6.500h2.800A2.200 2.200 0 0 1 21 8.700v8.600a2.200 2.200 0 0 1-2.200 2.200H5.200A2.200 2.200 0 0 1 3 17.300V8.700a2.200 2.200 0 0 1 2.200-2.200zM8.500 12.600a3.500 3.500 0 1 0 7 0 3.500 3.500 0 1 0-7 0z"
				/>
				<circle cx="12" cy="12.600" r="1.600" fill="var(--b)" />
			</>
		)
	},
	{
		id: "clock",
		names: ["=reloj", "=clock", "alarmas y reloj", "alarms and clock", "reloj de windows"],
		petals: "six",
		colors: ["#ffb199", "#e5603a"],
		symbol: (
			<>
				<circle cx="12" cy="12" r="8.300" fill="none" stroke="var(--a)" strokeWidth={2.2} />
				<path
					d="M12 7.600v4.600l3.100 2"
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
		id: "calendar",
		names: ["=calendario", "calendario de windows", "windows calendar"],
		petals: "clover",
		colors: ["#9ec5ff", "#3a6fd8"],
		symbol: (
			<>
				<rect x="3.800" y="5" width="16.400" height="15.200" rx="2.400" fill="var(--a)" />
				<rect x="3.800" y="5" width="16.400" height="4.200" rx="2.400" fill="var(--b)" />
				<path
					d="M8.500 3.200v3.600M15.500 3.200v3.600"
					stroke="var(--a)"
					strokeWidth={2.2}
					strokeLinecap="round"
				/>
				<rect x="7" y="11.200" width="2.400" height="2.200" rx=".500" fill="var(--b)" />
				<rect x="10.800" y="11.200" width="2.400" height="2.200" rx=".500" fill="var(--b)" />
				<rect x="14.600" y="11.200" width="2.400" height="2.200" rx=".500" fill="var(--b)" />
				<rect x="7" y="15.400" width="2.400" height="2.200" rx=".500" fill="var(--b)" />
				<rect x="10.800" y="15.400" width="2.400" height="2.200" rx=".500" fill="var(--b)" />
			</>
		)
	},
	{
		id: "weather",
		names: ["el tiempo", "=weather", "clima de windows"],
		exe: [],
		petals: "sun",
		colors: ["#8fd8ff", "#2f86e0"],
		symbol: (
			<>
				<circle cx="16.200" cy="7.600" r="4.700" fill="#ffd54a" />
				<path
					d="M6.600 19.500A4.200 4.200 0 0 1 6.300 11.100A5.700 5.700 0 0 1 17.200 11.900A3.800 3.800 0 0 1 17.500 19.500Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "maps",
		names: ["=mapas", "=maps", "mapas de windows", "windows maps"],
		petals: "ten",
		colors: ["#7fe0a0", "#22a05b"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					fill="var(--a)"
					d="M12 3.200a5.600 5.600 0 0 0-5.600 5.600c0 4.300 5.600 11.900 5.600 11.900s5.600-7.600 5.600-11.900A5.600 5.600 0 0 0 12 3.200zM10 8.800a2 2 0 1 0 4 0 2 2 0 1 0-4 0z"
				/>
			</>
		)
	},
	{
		id: "store",
		names: ["microsoft store", "=store", "tienda de microsoft", "windows store"],
		petals: "daisy",
		colors: ["#8cc8ff", "#2a6fd1"],
		symbol: (
			<>
				<path
					d="M5.400 7.600h13.200l-1.100 11.200a1.600 1.600 0 0 1-1.600 1.400H8.100a1.600 1.600 0 0 1-1.600-1.400z"
					fill="var(--a)"
				/>
				<path
					d="M9 9.800V6a3 3 0 0 1 6 0v3.800"
					fill="none"
					stroke="var(--a)"
					strokeWidth={1.9}
					strokeLinecap="round"
				/>
				<rect x="8.800" y="11" width="2.600" height="2.600" rx=".500" fill="var(--b)" />
				<rect x="12.600" y="11" width="2.600" height="2.600" rx=".500" fill="var(--b)" />
				<rect x="8.800" y="14.600" width="2.600" height="2.600" rx=".500" fill="var(--b)" />
				<rect x="12.600" y="14.600" width="2.600" height="2.600" rx=".500" fill="var(--b)" />
			</>
		)
	},
	{
		id: "sticky-notes",
		names: ["notas rapidas", "sticky notes", "notas adhesivas"],
		petals: "five",
		colors: ["#ffe98a", "#f2b705"],
		ink: "#5a4300",
		symbol: (
			<>
				<path
					d="M4.500 6.600a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v7.800L13.200 20.500H6.500a2 2 0 0 1-2-2z"
					fill="var(--a)"
				/>
				<path d="M19.500 14.400h-3.600a2.700 2.700 0 0 0-2.700 2.700v3.400z" fill="var(--b)" />
				<path
					d="M7.800 9.500h8.400M7.800 12.600h5"
					fill="none"
					stroke="var(--b)"
					strokeWidth={1.8}
					strokeLinecap="round"
				/>
			</>
		)
	},
	{
		id: "to-do",
		names: ["microsoft to do", "=todo"],
		petals: "seven",
		colors: ["#7aa8ff", "#2c5fd6"],
		symbol: (
			<>
				<path
					d="M4.700 12.300L9.500 17.100"
					fill="none"
					stroke="var(--b)"
					strokeWidth={4.2}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M9.500 17.100L19.400 7.200"
					fill="none"
					stroke="var(--a)"
					strokeWidth={4.2}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "phone-link",
		names: ["enlace movil", "phone link", "tu telefono", "your phone"],
		petals: "seven",
		colors: ["#b9a7ff", "#6a4fd6"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					fill="var(--a)"
					d="M7 5.400A2.400 2.400 0 0 1 9.400 3h5.200A2.400 2.400 0 0 1 17 5.400v13.200a2.400 2.400 0 0 1-2.400 2.400H9.400A2.400 2.400 0 0 1 7 18.600zM9.500 6.500v9.500h5V6.500z"
				/>
				<circle cx="12" cy="17.600" r=".900" fill="var(--b)" />
			</>
		)
	},
	{
		id: "quick-assist",
		names: ["asistencia rapida", "quick assist"],
		exe: ["quickassist"],
		petals: "clover",
		colors: ["#62d6ff", "#0b5fc0"],
		symbol: (
			<>
				<path
					d="M9.4 4.6A1.6 1.6 0 0 1 11 3L19.8 3A1.6 1.6 0 0 1 21.4 4.6L21.4 11A1.6 1.6 0 0 1 19.8 12.6L16.8 12.6A0.4 0.4 0 0 1 16.4 12.2L16.4 7.5A1.4 1.4 0 0 0 15 6.1L9.8 6.1A0.4 0.4 0 0 1 9.4 5.7Z"
					fill="var(--b)"
				/>
				<path
					d="M4.3 7.5H13.3A1.7 1.7 0 0 1 15 9.2V15.4A1.7 1.7 0 0 1 13.3 17.1H4.3A1.7 1.7 0 0 1 2.6 15.4V9.2A1.7 1.7 0 0 1 4.3 7.5Z"
					fill="var(--a)"
				/>
				<path
					d="M7.6 17H10V19H11.4A1.05 1.05 0 0 1 11.4 21.1H6.2A1.05 1.05 0 0 1 6.2 19H7.6Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "remote-desktop",
		names: ["conexion a escritorio remoto", "remote desktop", "mstsc"],
		exe: ["mstsc"],
		petals: "six",
		colors: ["#a5d8f0", "#3a94c2"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M2.5 6A2.6 2.6 0 0 1 5.1 3.4L18.9 3.4A2.6 2.6 0 0 1 21.5 6L21.5 14.6A2.6 2.6 0 0 1 18.9 17.2L5.1 17.2A2.6 2.6 0 0 1 2.5 14.6ZM10.27 17.16A0.2 0.2 0 0 1 10.46 17L13.54 17A0.2 0.2 0 0 1 13.73 17.16L14.45 20.36A0.2 0.2 0 0 1 14.25 20.6L9.75 20.6A0.2 0.2 0 0 1 9.55 20.36Z"
					fill="var(--a)"
				/>
				<path
					d="M7 8.900L10 11.700L7 14.500"
					fill="none"
					stroke="var(--b)"
					strokeWidth={2.2}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M17 6.100L14 8.900L17 11.700"
					fill="none"
					stroke="var(--b)"
					strokeWidth={2.2}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M8.300 20.600H15.700"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	},
	{
		id: "windows-security",
		names: ["seguridad de windows", "windows security", "windows defender"],
		petals: "clover",
		colors: ["#7ee2a8", "#18a058"],
		symbol: (
			<>
				<path
					d="M12 3.500L18.200 5.700C19 6 19.500 6.700 19.500 7.500V11.700C19.500 15.900 16.600 19 12 20.700C7.400 19 4.500 15.900 4.500 11.700V7.500C4.500 6.700 5 6 5.800 5.700Z"
					fill="none"
					stroke="var(--b)"
					strokeWidth={1.9}
					strokeLinejoin="round"
				/>
				<path
					fillRule="evenodd"
					d="M12 5.900L16.900 7.700C17.200 7.800 17.300 8 17.300 8.200V11.700C17.300 14.800 15.300 17.100 12 18.400C8.700 17.100 6.700 14.800 6.700 11.700V8.200C6.700 8 6.800 7.800 7.100 7.700ZM8.59 12.23A0.5 0.5 0 0 0 8.6 12.93L10.8 15.03A0.6 0.6 0 0 0 11.65 15.01L15.46 10.91A0.5 0.5 0 0 0 15.43 10.21L14.77 9.59A0.5 0.5 0 0 0 14.06 9.62L11.3 12.6A0.2 0.2 0 0 1 11.01 12.61L9.92 11.56A0.5 0.5 0 0 0 9.21 11.57Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "sound-recorder",
		names: [
			"grabadora de sonido",
			"grabadora de sonidos",
			"grabadora de voz",
			"sound recorder",
			"voice recorder"
		],
		exe: ["soundrecorder"],
		petals: "six",
		colors: ["#ff9aa8", "#d63a4f"],
		symbol: (
			<>
				<rect x="9" y="3.200" width="6" height="11" rx="3" fill="var(--a)" />
				<path
					d="M6.200 11a5.800 5.800 0 0 0 11.600 0M12 16.800V20M8.800 20.500h6.400"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2}
					strokeLinecap="round"
				/>
				<circle cx="18.600" cy="5" r="2" fill="var(--b)" />
			</>
		)
	},
	{
		id: "magnifier",
		names: ["lupa de windows", "windows magnifier", "magnifier"],
		exe: ["magnify"],
		petals: "ten",
		colors: ["#c6d2ff", "#4f63d6"],
		symbol: (
			<>
				<path
					d="M15.800 15.800L19.800 19.800"
					fill="none"
					stroke="var(--b)"
					strokeWidth={3.4}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					fillRule="evenodd"
					d="M2.7 10.4a7.7 7.7 0 1 0 15.4 0a7.7 7.7 0 1 0 -15.4 0ZM9.400 6.300H11.400V9.400H14.500V11.400H11.400V14.500H9.400V11.400H6.300V9.400H9.400Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "character-map",
		names: ["mapa de caracteres", "character map", "=charmap"],
		exe: ["charmap"],
		petals: "eight",
		colors: ["#bac6d6", "#54667f"],
		symbol: (
			<>
				<path
					d="M5.400 2.800H13.400A2.600 2.600 0 0 1 16 5.400V6.300H9.500A3.200 3.200 0 0 0 6.300 9.500V16H5.400A2.600 2.600 0 0 1 2.800 13.400V5.400A2.600 2.600 0 0 1 5.400 2.800Z"
					fill="var(--b)"
				/>
				<path
					fillRule="evenodd"
					d="M7.6 10.4A2.8 2.8 0 0 1 10.4 7.6L18.5 7.6A2.8 2.8 0 0 1 21.3 10.4L21.3 18.5A2.8 2.8 0 0 1 18.5 21.3L10.4 21.3A2.8 2.8 0 0 1 7.6 18.5ZM10.35 18.6H13.5V15.64A2.25 2.25 0 1 1 15.4 15.64V18.6H18.55V16.88H16.74A4 4 0 1 0 12.16 16.88H10.35Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "disk-cleanup",
		names: ["liberador de espacio en disco", "limpieza de disco", "disk cleanup"],
		exe: ["cleanmgr"],
		petals: "clover",
		colors: ["#9be8c4", "#2aa173"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M17.76 11.8A7.7 7.7 0 1 1 12.2 6.24A5.7 5.7 0 0 0 17.76 11.8ZM8.1 13.7a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0Z"
					fill="var(--a)"
				/>
				<path
					d="M17.9 1.5C18.82 4.63 19.37 5.18 22.5 6.1C19.37 7.02 18.82 7.57 17.9 10.7C16.98 7.57 16.43 7.02 13.3 6.1C16.43 5.18 16.98 4.63 17.9 1.5Z"
					fill="var(--a)"
				/>
				<path d="M9.4 13.7a0.9 0.9 0 1 0 1.8 0a0.9 0.9 0 1 0 -1.8 0Z" fill="var(--b)" />
			</>
		)
	},
	{
		id: "disk-management",
		names: [
			"administracion de discos",
			"administrador de discos",
			"disk management",
			"desfragmentar",
			"optimizar unidades"
		],
		exe: ["diskmgmt"],
		petals: "seven",
		colors: ["#a8c8ff", "#4a6fd0"],
		symbol: (
			<>
				<circle cx="12" cy="12" r="8.200" fill="none" stroke="var(--a)" strokeWidth={2} />
				<path d="M12 3.800a8.200 8.200 0 0 1 0 16.400z" fill="var(--b)" />
				<circle cx="12" cy="12" r="1.800" fill="var(--a)" />
			</>
		)
	},
	{
		id: "device-manager",
		names: ["administrador de dispositivos", "device manager"],
		exe: ["devmgmt"],
		petals: "six",
		colors: ["#b8c6d6", "#55708f"],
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
					d="M5.3 8A2.7 2.7 0 0 1 8 5.3L16 5.3A2.7 2.7 0 0 1 18.7 8L18.7 16A2.7 2.7 0 0 1 16 18.7L8 18.7A2.7 2.7 0 0 1 5.3 16ZM9.3 10.5A1.2 1.2 0 0 1 10.5 9.3L13.5 9.3A1.2 1.2 0 0 1 14.7 10.5L14.7 13.5A1.2 1.2 0 0 1 13.5 14.7L10.5 14.7A1.2 1.2 0 0 1 9.3 13.5Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "services",
		names: ["servicios de windows", "windows services", "=servicios", "=services"],
		petals: "daisy",
		colors: ["#94e0d6", "#1f8c86"],
		symbol: (
			<>
				<rect x="3.800" y="4" width="16.400" height="5" rx="1.800" fill="var(--a)" />
				<rect x="3.800" y="9.500" width="16.400" height="5" rx="1.800" fill="var(--b)" />
				<rect x="3.800" y="15" width="16.400" height="5" rx="1.800" fill="var(--a)" />
				<circle cx="17" cy="6.500" r="1.100" fill="var(--b)" />
				<circle cx="17" cy="17.500" r="1.100" fill="var(--b)" />
			</>
		)
	},
	{
		id: "event-viewer",
		names: ["visor de eventos", "event viewer"],
		exe: ["eventvwr"],
		petals: "ten",
		colors: ["#e0b8ff", "#8a4fd0"],
		symbol: (
			<>
				<rect
					x="4"
					y="3.800"
					width="16"
					height="16.400"
					rx="2.400"
					fill="none"
					stroke="var(--a)"
					strokeWidth={1.9}
				/>
				<circle cx="8" cy="8.500" r="1.100" fill="var(--a)" />
				<path d="M10.500 8.500h5.500" stroke="var(--a)" strokeWidth={1.9} strokeLinecap="round" />
				<circle cx="8" cy="12.600" r="1.100" fill="var(--b)" />
				<path d="M10.500 12.600h5.500" stroke="var(--b)" strokeWidth={1.9} strokeLinecap="round" />
				<circle cx="8" cy="16.700" r="1.100" fill="var(--b)" />
				<path d="M10.500 16.700h3.500" stroke="var(--b)" strokeWidth={1.9} strokeLinecap="round" />
			</>
		)
	},
	{
		id: "resource-monitor",
		names: ["monitor de recursos", "resource monitor"],
		exe: ["resmon"],
		petals: "eight",
		colors: ["#8ff0c0", "#1fa77a"],
		symbol: (
			<>
				<path
					d="M6.300 17.700A8 8 0 1 1 17.700 17.700"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.2}
					strokeLinecap="round"
				/>
				<path d="M12 12l3.600-3.400" stroke="var(--a)" strokeWidth={2.2} strokeLinecap="round" />
				<circle cx="12" cy="12" r="1.600" fill="var(--a)" />
			</>
		)
	},
	{
		id: "task-scheduler",
		names: ["programador de tareas", "task scheduler"],
		exe: ["taskschd"],
		petals: "five",
		colors: ["#ffd29a", "#e8842e"],
		symbol: (
			<>
				<path
					d="M18.500 12a6.500 6.500 0 1 1-2-4.700"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.2}
					strokeLinecap="round"
				/>
				<path
					d="M18.800 4.600v3.600h-3.600"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.2}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M12 8.600V12l2.400 1.600"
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
		id: "system-information",
		names: ["informacion del sistema", "system information", "msinfo32"],
		petals: "seven",
		colors: ["#9fd0ff", "#3f7fd6"],
		symbol: (
			<path
				fillRule="evenodd"
				d="M2.9 12a9.1 9.1 0 1 0 18.2 0a9.1 9.1 0 1 0 -18.2 0ZM10.55 7.7a1.45 1.45 0 1 0 2.9 0a1.45 1.45 0 1 0 -2.9 0ZM10.700 11.900A1.300 1.300 0 0 1 13.300 11.900V16.600A1.300 1.300 0 0 1 10.700 16.600Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "wordpad",
		names: ["wordpad"],
		petals: "clover",
		colors: ["#b3d7ff", "#3a7bd5"],
		symbol: (
			<>
				<path
					d="M6 3.600h8.200L19 8.400V19.600a1.800 1.800 0 0 1-1.800 1.800H6a1.800 1.800 0 0 1-1.800-1.800V5.400A1.800 1.800 0 0 1 6 3.600z"
					fill="var(--a)"
				/>
				<path d="M14.200 3.600v4.800H19z" fill="var(--b)" />
				<path
					d="M7.500 11.500h8M7.500 14.500h8M7.500 17.500h5"
					stroke="var(--b)"
					strokeWidth={1.8}
					strokeLinecap="round"
				/>
			</>
		)
	},
	{
		id: "on-screen-keyboard",
		names: ["teclado en pantalla", "on screen keyboard", "osk"],
		petals: "six",
		colors: ["#b6bdcb", "#4c5569"],
		symbol: (
			<path
				fillRule="evenodd"
				d="M2.5 8.3A2.6 2.6 0 0 1 5.1 5.7L18.9 5.7A2.6 2.6 0 0 1 21.5 8.3L21.5 15.7A2.6 2.6 0 0 1 18.9 18.3L5.1 18.3A2.6 2.6 0 0 1 2.5 15.7ZM4.9 8.5A0.5 0.5 0 0 1 5.4 8L6.4 8A0.5 0.5 0 0 1 6.9 8.5L6.9 9.5A0.5 0.5 0 0 1 6.4 10L5.4 10A0.5 0.5 0 0 1 4.9 9.5ZM4.9 11.65A0.5 0.5 0 0 1 5.4 11.15L6.4 11.15A0.5 0.5 0 0 1 6.9 11.65L6.9 12.65A0.5 0.5 0 0 1 6.4 13.15L5.4 13.15A0.5 0.5 0 0 1 4.9 12.65ZM7.95 8.5A0.5 0.5 0 0 1 8.45 8L9.45 8A0.5 0.5 0 0 1 9.95 8.5L9.95 9.5A0.5 0.5 0 0 1 9.45 10L8.45 10A0.5 0.5 0 0 1 7.95 9.5ZM7.95 11.65A0.5 0.5 0 0 1 8.45 11.15L9.45 11.15A0.5 0.5 0 0 1 9.95 11.65L9.95 12.65A0.5 0.5 0 0 1 9.45 13.15L8.45 13.15A0.5 0.5 0 0 1 7.95 12.65ZM11 8.5A0.5 0.5 0 0 1 11.5 8L12.5 8A0.5 0.5 0 0 1 13 8.5L13 9.5A0.5 0.5 0 0 1 12.5 10L11.5 10A0.5 0.5 0 0 1 11 9.5ZM11 11.65A0.5 0.5 0 0 1 11.5 11.15L12.5 11.15A0.5 0.5 0 0 1 13 11.65L13 12.65A0.5 0.5 0 0 1 12.5 13.15L11.5 13.15A0.5 0.5 0 0 1 11 12.65ZM14.05 8.5A0.5 0.5 0 0 1 14.55 8L15.55 8A0.5 0.5 0 0 1 16.05 8.5L16.05 9.5A0.5 0.5 0 0 1 15.55 10L14.55 10A0.5 0.5 0 0 1 14.05 9.5ZM14.05 11.65A0.5 0.5 0 0 1 14.55 11.15L15.55 11.15A0.5 0.5 0 0 1 16.05 11.65L16.05 12.65A0.5 0.5 0 0 1 15.55 13.15L14.55 13.15A0.5 0.5 0 0 1 14.05 12.65ZM17.1 8.5A0.5 0.5 0 0 1 17.6 8L18.6 8A0.5 0.5 0 0 1 19.1 8.5L19.1 9.5A0.5 0.5 0 0 1 18.6 10L17.6 10A0.5 0.5 0 0 1 17.1 9.5ZM17.1 11.65A0.5 0.5 0 0 1 17.6 11.15L18.6 11.15A0.5 0.5 0 0 1 19.1 11.65L19.1 12.65A0.5 0.5 0 0 1 18.6 13.15L17.6 13.15A0.5 0.5 0 0 1 17.1 12.65ZM7.95 14.9A0.6 0.6 0 0 1 8.55 14.3L15.45 14.3A0.6 0.6 0 0 1 16.05 14.9L16.05 15.6A0.6 0.6 0 0 1 15.45 16.2L8.55 16.2A0.6 0.6 0 0 1 7.95 15.6Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "narrator",
		names: ["=narrador", "=narrator", "narrador de windows"],
		petals: "eight",
		colors: ["#ffb0e0", "#c8438a"],
		symbol: (
			<>
				<path
					d="M4 9.600h3.200L11.600 6v12l-4.400-3.600H4z"
					fill="var(--a)"
					strokeLinejoin="round"
				/>
				<path
					d="M14.600 9.200a4 4 0 0 1 0 5.600M17.400 6.600a7.600 7.600 0 0 1 0 10.800"
					fill="none"
					stroke="var(--b)"
					strokeWidth={1.9}
					strokeLinecap="round"
				/>
			</>
		)
	},
	{
		id: "feedback-hub",
		names: ["centro de opiniones", "feedback hub", "centro de comentarios"],
		petals: "ten",
		colors: ["#9af0e0", "#2a9f96"],
		symbol: (
			<path
				fillRule="evenodd"
				d="M5.200 4H18.800A2.500 2.500 0 0 1 21.300 6.500V14.300A2.500 2.500 0 0 1 18.800 16.800H12.300L8.300 20.500C7.800 21 7 20.600 7 19.900V16.800H5.200A2.500 2.500 0 0 1 2.700 14.300V6.500A2.500 2.500 0 0 1 5.200 4ZM6.15 10.4a1.35 1.35 0 1 0 2.7 0a1.35 1.35 0 1 0 -2.7 0ZM10.65 10.4a1.35 1.35 0 1 0 2.7 0a1.35 1.35 0 1 0 -2.7 0ZM15.15 10.4a1.35 1.35 0 1 0 2.7 0a1.35 1.35 0 1 0 -2.7 0Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "get-help",
		names: ["obtener ayuda", "get help", "ayuda de windows"],
		petals: "seven",
		colors: ["#8fd0ff", "#2a84d0"],
		symbol: (
			<>
				<circle cx="12" cy="12" r="8.300" fill="none" stroke="var(--a)" strokeWidth={2} />
				<path
					d="M9.400 9.600a2.600 2.600 0 1 1 3.700 2.400c-.7.400-1.100 1-1.100 1.800v.5"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2}
					strokeLinecap="round"
				/>
				<circle cx="12" cy="17.200" r="1.200" fill="var(--a)" />
			</>
		)
	},
	{
		id: "tips",
		names: ["=sugerencias", "=tips", "consejos de windows"],
		petals: "clover",
		colors: ["#fff0a0", "#f5c033"],
		ink: "#5a4300",
		symbol: (
			<>
				<path
					d="M12 5.900A5.600 5.600 0 0 0 8.700 16C9.200 16.400 9.500 16.900 9.500 17.500H14.500C14.500 16.900 14.800 16.400 15.300 16A5.600 5.600 0 0 0 12 5.900Z"
					fill="var(--a)"
				/>
				<path
					d="M10.200 20.200H13.800"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.2}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M12 3.8L12 2.4M17.9 6.55L18.97 5.65M19.68 12.04L21.08 12.13M4.32 12.04L2.92 12.13M6.1 6.55L5.03 5.65"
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
		id: "get-started",
		names: ["=introduccion", "get started", "primeros pasos"],
		petals: "ten",
		colors: ["#ffc3e0", "#e0559a"],
		symbol: (
			<g transform="rotate(42 12 12)">
				<path
					d="M8.200 10.500L4.900 13.700C4.500 14.100 4.300 14.600 4.300 15.200V19L8.600 16.700ZM15.800 10.500L19.100 13.700C19.500 14.100 19.700 14.600 19.700 15.200V19L15.400 16.700Z"
					fill="var(--b)"
				/>
				<path
					fillRule="evenodd"
					d="M12 0.900C15 3.200 16.700 6.500 16.700 10.200C16.700 12.700 16 15.200 14.900 17.600H9.100C8 15.200 7.300 12.700 7.300 10.200C7.300 6.500 9 3.200 12 0.900ZM9.9 8.9a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0 -4.2 0Z"
					fill="var(--a)"
				/>
				<path
					d="M12 19.900V22.300"
					fill="none"
					stroke="var(--a)"
					strokeWidth={2.3}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</g>
		)
	},
	{
		id: "news",
		names: ["=noticias", "=news", "microsoft news", "noticias de microsoft"],
		petals: "six",
		colors: ["#ff9a9a", "#d63f3f"],
		symbol: (
			<>
				<path
					d="M18.900 8.600H20A1.500 1.500 0 0 1 21.500 10.100V17.200A2.400 2.400 0 0 1 18.900 18.800Z"
					fill="var(--b)"
				/>
				<path
					fillRule="evenodd"
					d="M4.200 4.200H15.900A1.700 1.700 0 0 1 17.600 5.900V17.300C17.600 18.300 17.900 19.100 18.500 19.800H5A2.500 2.500 0 0 1 2.500 17.300V5.900A1.700 1.700 0 0 1 4.200 4.200ZM5.500 7V9.200H14.600V7ZM5.500 11.100V16.300H9.500V11.100ZM11.200 11.100V12.900H14.600V11.100ZM11.200 14.500V16.300H14.600V14.500Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "bing",
		names: ["bing"],
		petals: "eight",
		colors: ["#8ee6ff", "#0f8fb8"],
		symbol: (
			<>
				<path d="M8.600 4v15.400" stroke="var(--a)" strokeWidth={2.6} strokeLinecap="round" />
				<circle cx="13.200" cy="14.400" r="4.800" fill="none" stroke="var(--a)" strokeWidth={2.6} />
			</>
		)
	},
	{
		id: "family",
		names: ["microsoft family safety", "family safety", "seguridad familiar"],
		petals: "clover",
		colors: ["#ffd6a0", "#e8843a"],
		symbol: (
			<>
				<circle cx="8.7" cy="7.1" r="3.9" fill="var(--a)" />
				<path
					d="M2.500 20.300V18.700C2.500 14.900 5 12.400 8.700 12.400C10.400 12.400 11.900 12.900 13 13.900C11.800 15.100 11.200 16.700 11.200 18.600V20.300Z"
					fill="var(--a)"
				/>
				<circle cx="17.2" cy="11.2" r="2.9" fill="var(--b)" />
				<path
					d="M12.900 20.300V18.900C12.900 16.700 14.700 15.300 17.200 15.300S21.500 16.700 21.500 18.900V20.300Z"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "print",
		names: ["cola de impresion", "print queue", "impresoras y escaneres", "printers and scanners"],
		petals: "eight",
		colors: ["#b9c6d8", "#51617c"],
		symbol: (
			<>
				<path
					d="M7.800 2.900H16.200A1.200 1.200 0 0 1 17.400 4.100V7H6.600V4.100A1.200 1.200 0 0 1 7.800 2.900Z"
					fill="var(--b)"
				/>
				<path
					fillRule="evenodd"
					d="M5 8.200H19A2.300 2.300 0 0 1 21.300 10.500V15.200A2 2 0 0 1 19.300 17.200H18.700V13.900A1.500 1.500 0 0 0 17.200 12.400H6.800A1.500 1.500 0 0 0 5.300 13.900V17.200H4.700A2 2 0 0 1 2.700 15.200V10.500A2.300 2.300 0 0 1 5 8.200ZM17.35 10.4a0.85 0.85 0 1 0 1.7 0a0.85 0.85 0 1 0 -1.7 0Z"
					fill="var(--a)"
				/>
				<path
					fillRule="evenodd"
					d="M6.7 14.9A1.1 1.1 0 0 1 7.8 13.8L16.2 13.8A1.1 1.1 0 0 1 17.3 14.9L17.3 20.1A1.1 1.1 0 0 1 16.2 21.2L7.8 21.2A1.1 1.1 0 0 1 6.7 20.1ZM8.900 15.900V17.100H15.100V15.900ZM8.900 18.200V19.400H12.900V18.200Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "scan",
		names: ["fax y escaner", "fax and scan", "windows fax and scan"],
		petals: "ten",
		colors: ["#93d9b5", "#1f7d5a"],
		symbol: (
			<>
				<path d="M5.800 11.600L19.700 5.700C20.500 8 20.600 9.900 20.200 11.600Z" fill="var(--b)" />
				<rect
					x="3.300"
					y="8.700"
					width="18"
					height="2.900"
					rx="1.450"
					fill="var(--a)"
					transform="rotate(-23 4 11)"
				/>
				<path
					fillRule="evenodd"
					d="M2.6 15.4A2.2 2.2 0 0 1 4.8 13.2L19.2 13.2A2.2 2.2 0 0 1 21.4 15.4L21.4 18.3A2.2 2.2 0 0 1 19.2 20.5L4.8 20.5A2.2 2.2 0 0 1 2.6 18.3ZM16.4 16.85a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0 -2.4 0ZM6.700 16.050A.800.800 0 0 0 6.700 17.650H11.500A.800.800 0 0 0 11.500 16.050Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "run",
		names: ["=ejecutar", "=run", "cuadro ejecutar", "run dialog"],
		petals: "six",
		colors: ["#a0a8b8", "#48506a"],
		symbol: (
			<>
				<path
					fillRule="evenodd"
					d="M10.200 4.300H19.200A2.300 2.300 0 0 1 21.500 6.600V17.400A2.300 2.300 0 0 1 19.200 19.700H10.200A2.300 2.300 0 0 1 7.900 17.400V6.600A2.300 2.300 0 0 1 10.200 4.300ZM12.500 8.300V15.700L18.700 12Z"
					fill="var(--a)"
				/>
				<path
					d="M4.300 7.600H5.400M3 12H5.400M4.300 16.400H5.400"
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
		id: "search",
		names: ["=buscar", "=search", "buscar en windows", "windows search"],
		petals: "seven",
		colors: ["#b9c5d8", "#55637e"],
		symbol: (
			<>
				<circle cx="10.3" cy="10.3" r="6.8" fill="none" stroke="var(--a)" strokeWidth={2.3} />
				<path
					d="M15.500 15.500L20 20"
					fill="none"
					stroke="var(--a)"
					strokeWidth={3.2}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<rect x="7.25" y="7.25" width="2.5" height="2.5" rx="0.5" fill="var(--a)" />
				<rect x="10.85" y="7.25" width="2.5" height="2.5" rx="0.5" fill="var(--a)" />
				<rect x="7.25" y="10.85" width="2.5" height="2.5" rx="0.5" fill="var(--a)" />
				<rect x="10.85" y="10.85" width="2.5" height="2.5" rx="0.5" fill="var(--a)" />
			</>
		)
	},
	{
		id: "drive",
		names: ["=disco local"],
		petals: "ten",
		colors: ["#bcc8d8", "#5a6a85"],
		symbol: (
			<>
				<path
					d="M5.82 6.1A1.7 1.7 0 0 1 7.32 5.2L16.68 5.2A1.7 1.7 0 0 1 18.18 6.1L20.27 10.02A0.8 0.8 0 0 1 19.57 11.2L4.43 11.2A0.8 0.8 0 0 1 3.73 10.02Z"
					fill="var(--b)"
				/>
				<path
					fillRule="evenodd"
					d="M2.7 14.5A2.2 2.2 0 0 1 4.9 12.3L19.1 12.3A2.2 2.2 0 0 1 21.3 14.5L21.3 17.1A2.2 2.2 0 0 1 19.1 19.3L4.9 19.3A2.2 2.2 0 0 1 2.7 17.1ZM16.05 15.8a1.25 1.25 0 1 0 2.5 0a1.25 1.25 0 1 0 -2.5 0ZM6.900 15A.800.800 0 0 0 6.900 16.600H11.300A.800.800 0 0 0 11.300 15Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "folder",
		names: ["=documentos"],
		petals: "clover",
		colors: ["#c4d9ff", "#4a86e0"],
		symbol: (
			<>
				<path
					d="M2.800 6.700A2.200 2.200 0 0 1 5 4.500H8.700C9.300 4.500 9.900 4.700 10.300 5.200L11.600 6.500C12 6.900 12.400 7.100 12.900 7.100H19A2.200 2.200 0 0 1 21.200 9.300V11.500H2.800Z"
					fill="var(--b)"
				/>
				<path
					d="M6.300 8.200V4.200A1.400 1.400 0 0 1 7.700 2.800H16.300A1.400 1.400 0 0 1 17.700 4.200V8.200Z"
					fill="var(--a)"
				/>
				<path
					d="M8.900 5.500H13.300"
					fill="none"
					stroke="var(--b)"
					strokeWidth={1.5}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M2.800 11.400A2 2 0 0 1 4.800 9.400H19.200A2 2 0 0 1 21.200 11.400V17.300A2.200 2.200 0 0 1 19 19.500H5A2.200 2.200 0 0 1 2.800 17.300Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "custom-folder",
		names: ["=carpeta"],
		petals: "five",
		colors: ["#ffc0dc", "#e0508a"],
		symbol: (
			<>
				<path
					d="M2.800 6.700A2.200 2.200 0 0 1 5 4.500H8.700C9.300 4.500 9.900 4.700 10.300 5.200L11.600 6.500C12 6.900 12.400 7.100 12.900 7.100H19A2.200 2.200 0 0 1 21.200 9.300V11.300H2.800Z"
					fill="var(--b)"
				/>
				<path
					fillRule="evenodd"
					d="M2.800 11.400A2 2 0 0 1 4.800 9.400H19.200A2 2 0 0 1 21.200 11.400V17.300A2.200 2.200 0 0 1 19 19.500H5A2.200 2.200 0 0 1 2.800 17.300ZM10.47 12.8A1.55 1.55 0 1 1 13.53 12.8A1.55 1.55 0 1 1 14.47 15.7A1.55 1.55 0 1 1 12 17.5A1.55 1.55 0 1 1 9.53 15.7A1.55 1.55 0 1 1 10.47 12.8Z"
					fill="var(--a)"
				/>
				<circle cx="12" cy="14.9" r="1" fill="var(--a)" />
			</>
		)
	},
	{
		id: "recycle-bin",
		names: ["papelera de reciclaje", "recycle bin"],
		petals: "eight",
		colors: ["#9ff0c4", "#1d9a68"],
		symbol: (
			<>
				<path
					d="M8.900 5V4.500A1.700 1.700 0 0 1 10.600 2.800H13.400A1.700 1.700 0 0 1 15.100 4.500V5"
					fill="none"
					stroke="var(--a)"
					strokeWidth={1.7}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<rect x="3.2" y="4.9" width="17.6" height="2.7" rx="1.35" fill="var(--a)" />
				<path
					d="M5.200 9.100H18.800L17.800 19.200A2.400 2.400 0 0 1 15.400 21.300H8.600A2.400 2.400 0 0 1 6.200 19.200Z"
					fill="var(--a)"
				/>
				<path
					d="M9.100 12.400L9.400 17.900M12 12.400V17.900M14.900 12.400L14.600 17.900"
					fill="none"
					stroke="var(--b)"
					strokeWidth={1.6}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</>
		)
	}
];
