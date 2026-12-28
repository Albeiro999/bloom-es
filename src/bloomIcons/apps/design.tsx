import type { BloomApp } from "../types";

const line = (width: number) => ({
	fill: "none",
	stroke: "var(--a)",
	strokeWidth: width,
	strokeLinecap: "round" as const,
	strokeLinejoin: "round" as const
});
const soft = (width: number) => ({ ...line(width), stroke: "var(--b)" });

export const design: BloomApp[] = [
	{
		id: "photoshop",
		names: ["adobe photoshop", "photoshop"],
		petals: "eight",
		colors: ["#4fbcff", "#0f7fd8", "#001e36"],
		symbol: (
			<>
				<path d="M5 19V5.5h4a3.6 3.6 0 0 1 0 7.2H5" {...line(2.6)} />
				<path
					d="M18.4 9.6c-.4-1.4-1.8-2.3-3.5-2.3-2 0-3.2 1-3.2 2.3 0 2.9 6.6 1.6 6.6 4.7 0 1.5-1.5 2.4-3.4 2.4-1.7 0-3.1-.8-3.6-2.2"
					{...line(2.3)}
				/>
			</>
		)
	},
	{
		id: "illustrator",
		names: ["adobe illustrator", "illustrator"],
		petals: "six",
		colors: ["#ffc56b", "#ff9a1a", "#d25f00"],
		ink: "#3d1600",
		symbol: (
			<>
				<path d="M3.6 19 8.2 5.5 12.8 19M5.6 14.4h5.2" {...line(2.4)} />
				<path d="M17 10v9" {...line(2.4)} />
				<circle cx={17} cy={6.6} r={1.4} fill="var(--a)" />
			</>
		)
	},
	{
		id: "premiere",
		names: ["adobe premiere pro", "premiere pro", "adobe premiere"],
		petals: "seven",
		colors: ["#9a9cff", "#3f3fd0", "#0c0c5c"],
		symbol: (
			<>
				<path d="M4.5 19V5.5h4a3.4 3.4 0 0 1 0 6.8h-4" {...line(2.4)} />
				<path d="M11.5 19v-8.5M11.5 13.5c0-2 1.3-3.2 3.3-3.2" {...line(2.4)} />
			</>
		)
	},
	{
		id: "after-effects",
		names: ["adobe after effects", "after effects"],
		petals: "five",
		colors: ["#c79bff", "#7a2fd4", "#2e0a5e"],
		symbol: (
			<>
				<path d="M2.6 19 7 5.5l4.4 13.5M4.5 14.4h5" {...line(2.2)} />
				<path
					d="M14.4 14.2h6.2c0-2.5-1.2-4.1-3-4.1s-3.2 1.8-3.2 4.4c0 2.7 1.4 4.4 3.5 4.4 1.2 0 2.1-.5 2.7-1.4"
					{...line(2.2)}
				/>
			</>
		)
	},
	{
		id: "lightroom",
		names: ["adobe lightroom", "lightroom", "lightroom classic"],
		petals: "clover",
		colors: ["#8fe3ff", "#1ba5d6", "#064a66"],
		symbol: (
			<>
				<path d="M5.5 5.5v13.5h7.4" {...line(2.6)} />
				<path d="M16 19v-8.6M16 13.8c0-2.4 1.3-3.8 3.4-3.8" {...line(2.4)} />
			</>
		)
	},
	{
		id: "indesign",
		names: ["adobe indesign", "indesign"],
		petals: "ten",
		colors: ["#ff8fb0", "#e0306a", "#6e0a2c"],
		symbol: (
			<>
				<path d="M5.5 5.5v13M3.6 5.5h3.8M3.6 18.5h3.8" {...line(2.2)} />
				<circle cx={14.6} cy={13.6} r={3.4} {...line(2.2)} />
				<path d="M18 6v12.5" {...line(2.2)} />
			</>
		)
	},
	{
		id: "adobe-xd",
		names: ["adobe xd", "=xd"],
		petals: "six",
		colors: ["#ff8cf6", "#c81fb6", "#470137"],
		symbol: (
			<>
				<path d="M3.8 5.5 10.4 18.5M10.4 5.5 3.8 18.5" {...line(2.4)} />
				<circle cx={15.4} cy={13.5} r={3.4} {...line(2.2)} />
				<path d="M18.8 5.5v13" {...line(2.2)} />
			</>
		)
	},
	{
		id: "audition",
		names: ["adobe audition", "=audition"],
		petals: "eight",
		colors: ["#4fe8cc", "#00a88a", "#00332a"],
		symbol: (
			<>
				<path d="M2.6 19 7 5.5l4.4 13.5M4.5 14.4h5" {...line(2.2)} />
				<path d="M13.6 8.5v5.1c0 2.2 1.2 3.4 3.1 3.4s3.2-1.2 3.2-3.4V8.5" {...line(2.4)} />
			</>
		)
	},
	{
		id: "media-encoder",
		names: ["adobe media encoder", "media encoder"],
		petals: "five",
		colors: ["#b8a2ff", "#6246d9", "#1e0d5c"],
		symbol: (
			<>
				<path d="M3.5 18.5V5.5L8 13l4.5-7.5v13" {...line(2.4)} />
				<path d="M15.5 12h5.5M18.4 9.3 21 12l-2.6 2.7" {...line(2.2)} />
			</>
		)
	},
	{
		id: "creative-cloud",
		names: ["creative cloud", "adobe creative cloud"],
		petals: "daisy",
		colors: ["#ff6b6b", "#da1f26", "#6e0a0f"],
		symbol: (
			<>
				<path d="M12.17 9.17A4.4 4.4 0 1 0 12.17 14.83" {...line(2.6)} />
				<path d="M18.57 9.17A4.4 4.4 0 1 0 18.57 14.83" {...line(2.6)} />
			</>
		)
	},
	{
		id: "figma",
		names: ["figma"],
		petals: "seven",
		colors: ["#2fd0ff", "#9b5cf6", "#ff5a4f"],
		symbol: (
			<>
				<rect x={6.5} y={2.5} width={5} height={5.4} rx={2.7} fill="var(--a)" />
				<circle cx={15.6} cy={5.2} r={2.7} fill="var(--a)" />
				<rect x={6.5} y={9.5} width={5} height={5.4} rx={2.7} fill="var(--a)" />
				<circle cx={15.6} cy={12.2} r={2.7} fill="var(--b)" />
				<circle cx={9} cy={18.5} r={2.5} fill="var(--a)" />
			</>
		)
	},
	{
		id: "canva",
		names: ["canva"],
		petals: "six",
		colors: ["#4ff0e0", "#00a9b5", "#5b2bd0"],
		symbol: (
			<path
				d="M19.4 15.2C17.2 19.2 13.9 21.2 10.7 21.2C6.4 21.2 3.8 17.9 4.2 13C4.7 7 9.6 2.8 14.2 2.8C17.4 2.8 19.2 4.6 18.9 7C18.6 9 17.1 10.3 15.6 10.2C14.5 10.1 14.1 9.3 14.5 8.5C15.3 7.1 15.4 5.2 13.7 5.1C11 5 8.1 8.6 7.7 13C7.4 16.6 8.9 18.6 11.4 18.5C13.9 18.4 16.2 16.9 17.9 14.6C18.4 14 19.7 14.4 19.4 15.2Z"
				fill="var(--a)"
			/>
		)
	},
	{
		id: "gimp",
		names: ["gimp"],
		petals: "clover",
		colors: ["#c9b694", "#7a6a4f", "#3e3424"],
		symbol: (
			<>
				<ellipse cx={12.6} cy={14.6} rx={4.8} ry={5.6} fill="var(--a)" />
				<circle cx={7.2} cy={7} r={1.6} fill="var(--a)" />
				<circle cx={10.4} cy={4.6} r={1.7} fill="var(--a)" />
				<circle cx={14.8} cy={4.4} r={1.8} fill="var(--a)" />
				<circle cx={18.2} cy={7.4} r={1.5} fill="var(--a)" />
			</>
		)
	},
	{
		id: "inkscape",
		names: ["inkscape"],
		petals: "eight",
		colors: ["#9aa6b8", "#3d4a5c", "#1b222d"],
		symbol: (
			<>
				<path
					d="M12 3.5s-6.2 7-6.2 11.2a6.2 6.2 0 0 0 12.4 0C18.2 10.5 12 3.5 12 3.5z"
					fill="var(--a)"
				/>
				<path d="M9.2 14.6a3 3 0 0 0 2.4 2.9" {...soft(1.8)} />
			</>
		)
	},
	{
		id: "krita",
		names: ["krita"],
		petals: "seven",
		colors: ["#8ee8c4", "#2fae88", "#0f5a44"],
		symbol: (
			<>
				<path
					d="M21.73 2.07C22.44 2.77 22.44 3.62 21.73 4.33L17.42 9.07L14.73 6.38L19.47 2.07C20.18 1.36 21.03 1.36 21.73 2.07Z"
					fill="var(--a)"
				/>
				<path
					d="M13.11 7.3A.5 .5 0 0 1 13.81 7.3L16.5 9.99A.5 .5 0 0 1 16.5 10.69L15.3 11.89A.5 .5 0 0 1 14.59 11.89L11.91 9.21A.5 .5 0 0 1 11.91 8.5Z"
					fill="var(--a)"
				/>
				<path
					d="M12.33 11.47L14.17 13.31C13.53 15.22 11.91 16.28 10.14 16.49C8.86 16.63 7.8 16.7 6.46 17.34C7.1 16 7.17 14.94 7.31 13.66C7.52 11.89 8.58 10.27 10.49 9.63L12.33 11.47Z"
					fill="var(--a)"
				/>
				<path d="M4.4 18.6C6.4 21 9.4 20.8 11.8 19.2S17 16.8 20 18.6" {...soft(2.8)} />
			</>
		)
	},
	{
		id: "blender",
		names: ["blender"],
		petals: "ten",
		colors: ["#ffb866", "#e87d0d", "#7d3f00"],
		symbol: (
			<>
				<path
					d="M12.51 2.91C12.81 3.18 13.68 4.01 14.26 4.55C14.85 5.1 15.43 5.65 16.01 6.2C16.6 6.75 17.18 7.29 17.76 7.84C18.35 8.39 19.22 9.21 19.51 9.49A1.45 1.45 0 0 1 17.46 11.54C17.19 11.24 16.37 10.37 15.82 9.79C15.27 9.2 14.72 8.62 14.18 8.04C13.63 7.45 13.08 6.87 12.53 6.29C11.98 5.7 11.16 4.83 10.89 4.54A1.15 1.15 0 0 1 12.51 2.91Z"
					fill="var(--a)"
				/>
				<path
					d="M4.2 7.75C4.63 7.74 5.93 7.7 6.8 7.67C7.67 7.65 8.53 7.63 9.4 7.6C10.27 7.58 11.13 7.55 12 7.53C12.87 7.5 14.17 7.46 14.6 7.45A1.45 1.45 0 0 1 14.6 10.35C14.17 10.34 12.87 10.3 12 10.28C11.13 10.25 10.27 10.23 9.4 10.2C8.53 10.17 7.67 10.15 6.8 10.12C5.93 10.1 4.63 10.06 4.2 10.05A1.15 1.15 0 0 1 4.2 7.75Z"
					fill="var(--a)"
				/>
				<path
					d="M2.45 15.23C2.78 14.96 3.78 14.16 4.44 13.63C5.11 13.1 5.77 12.57 6.43 12.04C7.1 11.51 7.76 10.98 8.43 10.44C9.09 9.91 10.09 9.12 10.42 8.85A1.45 1.45 0 0 1 12.16 11.17C11.82 11.41 10.77 12.15 10.08 12.64C9.39 13.13 8.69 13.62 8 14.11C7.31 14.61 6.61 15.1 5.92 15.59C5.22 16.08 4.18 16.82 3.84 17.06A1.15 1.15 0 0 1 2.45 15.23Z"
					fill="var(--a)"
				/>
				<path d="M9.1 14.4a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0 -11 0Z" {...line(2.9)} />
				<path d="M12.5 14.4a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0 -4.2 0Z" fill="var(--a)" />
			</>
		)
	},
	{
		id: "cinema-4d",
		names: ["cinema 4d", "cinema4d"],
		petals: "sun",
		colors: ["#8fb5e0", "#3a6aa8", "#16375c"],
		symbol: (
			<>
				<path
					d="M6.43 14.48A6.1 6.1 0 1 1 17.57 9.52A9.7 2.9 -24 0 1 6.43 14.48Z"
					fill="var(--a)"
				/>
				<path
					d="M10.75 17.97A9.7 2.9 -24 0 0 17.27 15.07A6.1 6.1 0 0 1 10.75 17.97Z"
					fill="var(--b)"
				/>
				<path d="M3.97 13.82A9.7 2.9 -24 1 0 18.73 7.25" {...line(2.3)} />
			</>
		)
	},
	{
		id: "maya",
		names: ["autodesk maya", "=maya"],
		petals: "six",
		colors: ["#8fbfff", "#4a7fe0", "#1b3c8a"],
		symbol: <path d="M4.2 18.5V6.2l7.8 9.2 7.8-9.2v12.3" {...line(2.4)} />
	},
	{
		id: "3ds-max",
		names: ["3ds max", "3dsmax", "autodesk 3ds max"],
		petals: "seven",
		colors: ["#8ee89a", "#2e9e4a", "#0f4d24"],
		symbol: (
			<path
				d="M5 7.4c1.4-1.4 3.1-2 4.9-2 2.9 0 4.6 1.3 4.6 3.4 0 1.6-1 2.6-2.9 3 2.1.3 3.3 1.5 3.3 3.2 0 2.4-1.9 3.9-5 3.9-1.9 0-3.7-.6-5.1-1.9"
				{...line(2.6)}
			/>
		)
	},
	{
		id: "zbrush",
		names: ["zbrush"],
		petals: "eight",
		colors: ["#ffe27a", "#ffb000", "#8a5a00"],
		ink: "#3d2400",
		symbol: <path d="M6 6.2h12.2L6 17.8h12.2" {...line(2.8)} />
	},
	{
		id: "sketchup",
		names: ["sketchup", "trimble sketchup"],
		petals: "five",
		colors: ["#7ad8ff", "#2a9fe6", "#0b5b8f"],
		symbol: (
			<>
				<path
					d="M12 2.86A.15 .15 0 0 0 11.78 2.73L5.49 6.36A.15 .15 0 0 0 5.42 6.49L5.42 9.84A.15 .15 0 0 0 5.64 9.97L11.93 6.34A.15 .15 0 0 0 12 6.21Z"
					fill="var(--b)"
				/>
				<path
					d="M18.58 14.26A.15 .15 0 0 0 18.36 14.13L12.08 17.76A.15 .15 0 0 0 12 17.89L12 21.24A.15 .15 0 0 0 12.23 21.37L18.51 17.74A.15 .15 0 0 0 18.58 17.61Z"
					fill="var(--b)"
				/>
				<path
					d="M12 2.86A.15 .15 0 0 1 12.23 2.73L18.51 6.36A.15 .15 0 0 1 18.58 6.49L18.58 9.84A.15 .15 0 0 1 18.36 9.97L12.08 6.34A.15 .15 0 0 1 12 6.21Z"
					fill="var(--a)"
				/>
				<path
					d="M5.42 6.66A.15 .15 0 0 1 5.64 6.53L18.51 13.96A.15 .15 0 0 1 18.58 14.09L18.58 17.44A.15 .15 0 0 1 18.36 17.57L5.49 10.14A.15 .15 0 0 1 5.42 10.01Z"
					fill="var(--a)"
				/>
				<path
					d="M5.42 14.26A.15 .15 0 0 1 5.64 14.13L11.93 17.76A.15 .15 0 0 1 12 17.89L12 21.24A.15 .15 0 0 1 11.78 21.37L5.49 17.74A.15 .15 0 0 1 5.42 17.61Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "autocad",
		names: ["autocad", "autocad lt"],
		petals: "six",
		colors: ["#ff7a7a", "#d91e26", "#6e0a0e"],
		symbol: (
			<>
				<path d="M3.2 19.2 12 4.6l8.8 14.6" {...line(2.8)} />
				<path d="M6.6 14.6h10.8" {...soft(2.2)} />
			</>
		)
	},
	{
		id: "revit",
		names: ["revit"],
		petals: "clover",
		colors: ["#6fc3ea", "#1f72a8", "#0a3a5c"],
		symbol: (
			<>
				<path d="M6.4 19.4V4.8h5.2a4 4 0 0 1 0 8H6.4" {...line(2.6)} />
				<path d="M11.8 12.8l5.6 6.6" {...line(2.6)} />
			</>
		)
	},
	{
		id: "fusion-360",
		names: ["fusion 360", "autodesk fusion"],
		petals: "eight",
		colors: ["#ffb07a", "#e8651c", "#7a2c05"],
		symbol: (
			<>
				<path
					d="M5.2 4.4A1 1 0 0 1 6.2 3.4L9.6 3.4L9.6 19.6A1 1 0 0 1 8.6 20.6L6.2 20.6A1 1 0 0 1 5.2 19.6Z"
					fill="var(--a)"
				/>
				<path
					d="M9.6 3.4L18.59 3.4A.7 .7 0 0 1 19.19 4.45L17.4 7.55A.7 .7 0 0 1 16.8 7.9L14.1 7.9Z"
					fill="var(--a)"
				/>
				<path d="M9.6 3.4L14.1 7.9L9.6 7.9Z" fill="var(--b)" />
				<path
					d="M9.6 10.6L15.79 10.6A.7 .7 0 0 1 16.39 11.65L14.47 14.97A.26 .26 0 0 1 14.25 15.1L14.1 15.1Z"
					fill="var(--a)"
				/>
				<path d="M9.6 10.6L14.1 15.1L9.6 15.1Z" fill="var(--b)" />
			</>
		)
	},
	{
		id: "solidworks",
		names: ["solidworks"],
		petals: "ten",
		colors: ["#ef5a60", "#b3121c", "#4f070c"],
		symbol: (
			<>
				<circle
					cx={12}
					cy={12}
					r={6.6}
					fill="none"
					stroke="var(--a)"
					strokeWidth={4.2}
					strokeDasharray="2.6 2.2"
				/>
				<circle cx={12} cy={12} r={2.8} {...line(2.2)} />
			</>
		)
	},
	{
		id: "freecad",
		names: ["freecad"],
		petals: "seven",
		colors: ["#ffa58a", "#e8501b", "#7a2410"],
		symbol: (
			<>
				<path d="M12 3.6 19.4 7.8v8.4L12 20.4 4.6 16.2V7.8Z" {...line(2.2)} />
				<path d="M4.6 7.8 12 12l7.4-4.2M12 12v8.4" {...soft(2)} />
			</>
		)
	},
	{
		id: "davinci-resolve",
		names: ["davinci resolve"],
		exe: ["resolve"],
		petals: "five",
		colors: ["#8fa8d8", "#3d5fb0", "#1b2a52"],
		symbol: (
			<>
				<circle cx={9.2} cy={9.8} r={5.2} {...line(1.9)} />
				<circle cx={14.8} cy={9.8} r={5.2} {...line(1.9)} />
				<circle cx={12} cy={14.4} r={5.2} {...line(1.9)} />
			</>
		)
	},
	{
		id: "capcut",
		names: ["capcut"],
		petals: "sun",
		colors: ["#a3aab8", "#4a5060", "#1d2029"],
		symbol: (
			<>
				<rect x={3.8} y={3.8} width={16.4} height={16.4} rx={4.2} {...line(2.2)} />
				<path d="M10 8.8 15.6 12 10 15.2Z" fill="var(--a)" />
			</>
		)
	},
	{
		id: "filmora",
		names: ["filmora", "wondershare filmora"],
		petals: "six",
		colors: ["#7fb0ff", "#3e6ee8", "#18357f"],
		symbol: (
			<>
				<path
					d="M3.9 4.6A1.8 1.8 0 0 1 5.7 2.8L18.95 2.8A.8 .8 0 0 1 19.68 3.93L18.21 7.13A.8 .8 0 0 1 17.49 7.6L10.6 7.6A.4 .4 0 0 0 10.2 8L10.2 19.8A1.4 1.4 0 0 1 8.8 21.2L5.7 21.2A1.8 1.8 0 0 1 3.9 19.4ZM5.5 5.1A.5 .5 0 0 1 6 4.6L7 4.6A.5 .5 0 0 1 7.5 5.1L7.5 6.1A.5 .5 0 0 1 7 6.6L6 6.6A.5 .5 0 0 1 5.5 6.1ZM5.5 9.1A.5 .5 0 0 1 6 8.6L7 8.6A.5 .5 0 0 1 7.5 9.1L7.5 10.1A.5 .5 0 0 1 7 10.6L6 10.6A.5 .5 0 0 1 5.5 10.1ZM5.5 13.1A.5 .5 0 0 1 6 12.6L7 12.6A.5 .5 0 0 1 7.5 13.1L7.5 14.1A.5 .5 0 0 1 7 14.6L6 14.6A.5 .5 0 0 1 5.5 14.1ZM5.5 17.1A.5 .5 0 0 1 6 16.6L7 16.6A.5 .5 0 0 1 7.5 17.1L7.5 18.1A.5 .5 0 0 1 7 18.6L6 18.6A.5 .5 0 0 1 5.5 18.1Z"
					fill="var(--a)"
					fillRule="evenodd"
				/>
				<path
					d="M11.6 11.19A1 1 0 0 1 13.12 10.34L18.02 13.35A1 1 0 0 1 18.02 15.05L13.12 18.06A1 1 0 0 1 11.6 17.21Z"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "vegas",
		names: ["vegas pro", "magix vegas"],
		petals: "seven",
		colors: ["#c9b8ff", "#7a5cdc", "#2f1c6e"],
		symbol: (
			<>
				<path
					d="M3.19 5.19A1 1 0 0 1 4.11 3.8L7.6 3.8A.6 .6 0 0 1 8.15 4.17L14.41 19.01A1 1 0 0 1 13.49 20.4L10.26 20.4A1 1 0 0 1 9.34 19.79Z"
					fill="var(--a)"
				/>
				<path
					d="M15.85 4.17A.6 .6 0 0 1 16.4 3.8L19.89 3.8A1 1 0 0 1 20.81 5.19L15.81 17.06A.5 .5 0 0 1 14.89 17.06L12.73 11.93A.5 .5 0 0 1 12.73 11.55Z"
					fill="var(--a)"
				/>
				<path
					d="M10.15 4.63A.6 .6 0 0 1 10.71 3.8L13.29 3.8A.6 .6 0 0 1 13.85 4.63L12.55 7.69A.6 .6 0 0 1 11.45 7.69Z"
					fill="var(--b)"
				/>
			</>
		)
	},
	{
		id: "coreldraw",
		names: ["coreldraw", "corel draw"],
		petals: "clover",
		colors: ["#6ff0a0", "#14a456", "#06482a"],
		symbol: (
			<>
				<path
					d="M12 2.5A2.2 7.4 0 0 1 14.2 9.9C14.2 13.3 12.99 15.1 12.57 17.7L11.43 17.7C11.01 15.1 9.8 13.3 9.8 9.9A2.2 7.4 0 0 1 12 2.5Z"
					fill="var(--a)"
				/>
				<path
					d="M12 2.5A5.1 7.4 0 0 1 17.1 9.9C17.1 13.3 14.29 15.1 13.33 17.7L12.57 17.7C12.99 15.1 14.2 13.3 14.2 9.9A2.2 7.4 0 0 0 12 2.5Z"
					fill="var(--b)"
				/>
				<path
					d="M12 2.5A5.1 7.4 0 0 0 6.9 9.9C6.9 13.3 9.71 15.1 10.67 17.7L11.43 17.7C11.01 15.1 9.8 13.3 9.8 9.9A2.2 7.4 0 0 1 12 2.5Z"
					fill="var(--b)"
				/>
				<path
					d="M12 2.5A7.9 7.4 0 0 1 19.9 9.9C19.9 13.3 15.55 15.1 14.05 17.7L13.33 17.7C14.29 15.1 17.1 13.3 17.1 9.9A5.1 7.4 0 0 0 12 2.5Z"
					fill="var(--a)"
				/>
				<path
					d="M12 2.5A7.9 7.4 0 0 0 4.1 9.9C4.1 13.3 8.45 15.1 9.95 17.7L10.67 17.7C9.71 15.1 6.9 13.3 6.9 9.9A5.1 7.4 0 0 1 12 2.5Z"
					fill="var(--a)"
				/>
				<path
					d="M10.8 19.1H13.2A0.8 0.8 0 0 1 14 19.9V20.7A0.8 0.8 0 0 1 13.2 21.5H10.8A0.8 0.8 0 0 1 10 20.7V19.9A0.8 0.8 0 0 1 10.8 19.1Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "clip-studio",
		names: ["clip studio paint", "clip studio"],
		petals: "eight",
		colors: ["#7fe8e8", "#15a0a8", "#0a4f55"],
		symbol: (
			<>
				<path
					d="M12 3.4c-3.2 3.6-4.4 7-4.4 10.4l4.4 4.2 4.4-4.2C16.4 10.4 15.2 7 12 3.4Z"
					fill="var(--a)"
				/>
				<path d="M12 9.4v8.6" {...soft(1.6)} />
			</>
		)
	},
	{
		id: "affinity",
		names: ["affinity photo", "affinity designer", "affinity publisher"],
		petals: "ten",
		colors: ["#ff8a8a", "#e0302e", "#7a1313"],
		symbol: (
			<>
				<path
					d="M10.96 4.8A1.2 1.2 0 0 1 13.04 4.8L17.74 12.95A.3 .3 0 0 1 17.48 13.4L13.1 13.4A.3 .3 0 0 1 12.84 13.25L9.55 7.55A.3 .3 0 0 1 9.55 7.25Z"
					fill="var(--a)"
				/>
				<path
					d="M20.23 17.25A1.2 1.2 0 0 1 19.19 19.05L9.78 19.05A.3 .3 0 0 1 9.52 18.6L11.71 14.8A.3 .3 0 0 1 11.97 14.65L18.55 14.65A.3 .3 0 0 1 18.81 14.8Z"
					fill="var(--b)"
				/>
				<path
					d="M4.81 19.05A1.2 1.2 0 0 1 3.77 17.25L8.48 9.1A.3 .3 0 0 1 9 9.1L11.19 12.9A.3 .3 0 0 1 11.19 13.2L7.9 18.9A.3 .3 0 0 1 7.64 19.05Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "paint-net",
		names: ["paint net"],
		exe: ["paintdotnet"],
		petals: "daisy",
		colors: ["#ffa0c4", "#e0508a", "#6e1a3f"],
		symbol: (
			<>
				<path
					d="M2.6 5.4A2.6 2.6 0 0 1 5.2 2.8L16.06 2.8A2.54 2.54 0 0 1 18.6 5.34L18.6 7.57A.8 .8 0 0 1 18.37 8.13L10.63 15.87A.8 .8 0 0 1 10.07 16.1L5.2 16.1A2.6 2.6 0 0 1 2.6 13.5ZM11.8 6.7a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0ZM5.6 14.1A.6 .6 0 0 1 5.11 13.14L8.1 9.13A.5 .5 0 0 1 8.9 9.13L10.79 11.62A.4 .4 0 0 1 10.75 12.15L8.92 13.98A.4 .4 0 0 1 8.63 14.1Z"
					fill="var(--a)"
					fillRule="evenodd"
				/>
				<path
					d="M22.1 7.88A1.4 1.4 0 0 1 24.08 7.88L24.22 8.02A1.4 1.4 0 0 1 24.22 10L20.4 13.82A1.4 1.4 0 0 1 18.42 13.82L18.28 13.68A1.4 1.4 0 0 1 18.28 11.7Z"
					fill="var(--a)"
				/>
				<path
					d="M15.74 13.39A.4 .4 0 0 1 16.3 13.39L18.71 15.8A.4 .4 0 0 1 18.71 16.36L17.86 17.21A.4 .4 0 0 1 17.29 17.21L14.89 14.81A.4 .4 0 0 1 14.89 14.24Z"
					fill="var(--a)"
				/>
				<path
					d="M15.24 16.86L16.87 18.48C16.23 20.11 14.89 20.89 13.4 21.1C12.27 21.24 11.42 21.38 10.29 21.81C10.72 20.68 10.86 19.83 11 18.7C11.21 17.21 11.99 15.87 13.62 15.23L15.24 16.86Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "aseprite",
		names: ["aseprite"],
		petals: "five",
		colors: ["#8fd8ff", "#3a8fd6", "#17406e"],
		symbol: (
			<>
				{[
					[7.5, 3],
					[4.5, 6],
					[16.5, 6],
					[4.5, 9],
					[16.5, 9],
					[4.5, 15],
					[16.5, 15],
					[4.5, 18],
					[16.5, 18],
					[10.5, 3],
					[13.5, 3]
				].map(([x, y]) => (
					<rect
						key={`${x}-${y}`}
						x={x + 0.2}
						y={y + 0.2}
						width={2.6}
						height={2.6}
						fill="var(--a)"
					/>
				))}
				{[4.5, 7.5, 10.5, 13.5, 16.5].map((x) => (
					<rect key={`bar-${x}`} x={x + 0.2} y={12.2} width={2.6} height={2.6} fill="var(--b)" />
				))}
			</>
		)
	},
	{
		id: "unity",
		names: ["=unity", "unity hub", "unity editor"],
		petals: "six",
		colors: ["#9aa3b5", "#4a5160", "#1a1d24"],
		symbol: (
			<path
				d="M12 12L12 20.5M16.56 17.87L12 20.5L7.44 17.87M12 12L4.64 7.75M4.64 13.02L4.64 7.75L9.2 5.12M12 12L19.36 7.75M14.8 5.11L19.36 7.75L19.36 13.02"
				{...line(2.7)}
			/>
		)
	},
	{
		id: "unreal-engine",
		names: ["unreal engine", "unreal editor"],
		petals: "eight",
		colors: ["#8fa2c4", "#2e3a52", "#14181f"],
		symbol: (
			<>
				<path d="M3.4 12a8.6 8.6 0 1 0 17.2 0a8.6 8.6 0 1 0 -17.2 0Z" {...line(1.9)} />
				<path
					d="M6.7 9.4C8.2 8.9 9.6 7.9 10.5 6.5V13.8C10.5 14.9 11 15.4 11.8 15.4C12.5 15.4 13.1 14.9 13.5 14.2V9.3C13.5 8.4 13.2 7.9 12.5 7.7C14.2 7.6 15.7 7.2 16.8 6.5V13.9C16.8 14.6 17.1 14.9 17.8 14.8C16.8 16.4 15.4 17.4 13.6 17.7L13.5 16C12.6 17.1 11.5 17.7 10.2 17.7C8.4 17.7 7.4 16.5 7.4 14.6V10.7C7.4 10 7.2 9.6 6.7 9.4Z"
					fill="var(--a)"
				/>
			</>
		)
	},
	{
		id: "godot",
		names: ["godot", "godot engine"],
		petals: "seven",
		colors: ["#7fd3ff", "#478cbf", "#2a4e6e"],
		symbol: (
			<>
				<path
					d="M12.76 6.3A.4 .4 0 0 0 13.15 5.96L13.45 4.15A.9 .9 0 0 1 14.54 3.42L16.31 3.84A.9 .9 0 0 1 17 4.71L17 6.47A.4 .4 0 0 0 17.19 6.82L18.22 7.43A.4 .4 0 0 0 18.72 7.37L19.39 6.65A.9 .9 0 0 1 20.82 6.8L21.49 7.9A.9 .9 0 0 1 21.47 8.88L20.59 10.17A.5 .5 0 0 0 20.5 10.45L20.5 15.56A5.24 5.24 0 0 1 15.26 20.8L8.74 20.8A5.24 5.24 0 0 1 3.5 15.56L3.5 10.45A.5 .5 0 0 0 3.41 10.17L2.53 8.88A.9 .9 0 0 1 2.51 7.9L3.18 6.8A.9 .9 0 0 1 4.61 6.65L5.28 7.37A.4 .4 0 0 0 5.78 7.43L6.81 6.82A.4 .4 0 0 0 7 6.47L7 4.71A.9 .9 0 0 1 7.69 3.84L9.46 3.42A.9 .9 0 0 1 10.55 4.15L10.85 5.96A.4 .4 0 0 0 11.24 6.3ZM4.9 12.1a2.8 2.8 0 1 0 5.6 0a2.8 2.8 0 1 0 -5.6 0ZM13.5 12.1a2.8 2.8 0 1 0 5.6 0a2.8 2.8 0 1 0 -5.6 0ZM11.15 12.45A.85 .85 0 0 1 12 11.6L12 11.6A.85 .85 0 0 1 12.85 12.45L12.85 14.15A.85 .85 0 0 1 12 15L12 15A.85 .85 0 0 1 11.15 14.15ZM7.6 17.55A.75 .75 0 0 1 8.35 16.8L15.65 16.8A.75 .75 0 0 1 16.4 17.55L16.4 17.55A.75 .75 0 0 1 15.65 18.3L8.35 18.3A.75 .75 0 0 1 7.6 17.55Z"
					fill="var(--a)"
					fillRule="evenodd"
				/>
				<path d="M6.75 12.3a1.35 1.35 0 1 0 2.7 0a1.35 1.35 0 1 0 -2.7 0Z" fill="var(--a)" />
				<path d="M14.55 12.3a1.35 1.35 0 1 0 2.7 0a1.35 1.35 0 1 0 -2.7 0Z" fill="var(--a)" />
			</>
		)
	},
	{
		id: "substance",
		names: ["substance painter", "substance designer", "substance 3d"],
		petals: "sun",
		colors: ["#ff9c86", "#e0452a", "#7a1c10"],
		symbol: (
			<>
				<circle cx={12} cy={12} r={7.4} fill="var(--a)" />
				<path d="M8.4 9.6a4.6 4.6 0 0 1 3.6-3" {...soft(1.8)} />
			</>
		)
	},
	{
		id: "sketch-book",
		names: ["sketchbook", "autodesk sketchbook"],
		petals: "clover",
		colors: ["#ffc2b3", "#e8705a", "#8a2a1d"],
		symbol: (
			<>
				<rect x={7.5} y={4} width={13} height={16} rx={2.2} fill="var(--b)" />
				<rect x={3.5} y={4.5} width={13} height={15.5} rx={2.2} fill="var(--a)" />
				<circle cx={6} cy={8} r={0.9} fill="var(--b)" />
				<circle cx={6} cy={12} r={0.9} fill="var(--b)" />
				<circle cx={6} cy={16} r={0.9} fill="var(--b)" />
			</>
		)
	},
	{
		id: "pureref",
		names: ["pureref"],
		petals: "six",
		colors: ["#d6c2ff", "#8c63e6", "#3c2280"],
		symbol: (
			<>
				<g transform="rotate(-8 9.3 10.5)">
					<path
						d="M2.8 7.2A2.2 2.2 0 0 1 5 5L13.6 5A2.2 2.2 0 0 1 15.8 7.2L15.8 13.8A2.2 2.2 0 0 1 13.6 16L5 16A2.2 2.2 0 0 1 2.8 13.8ZM10.8 8.5a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0 -2.8 0ZM5.88 14.1A.6 .6 0 0 1 5.39 13.15L7.92 9.66A.6 .6 0 0 1 8.89 9.65L11.49 13.14A.6 .6 0 0 1 11 14.1Z"
						fill="var(--a)"
						fillRule="evenodd"
					/>
				</g>
				<g transform="rotate(9 17 17)">
					<path
						d="M12.4 15.4A1.8 1.8 0 0 1 14.2 13.6L19.2 13.6A1.8 1.8 0 0 1 21 15.4L21 19A1.8 1.8 0 0 1 19.2 20.8L14.2 20.8A1.8 1.8 0 0 1 12.4 19Z"
						fill="var(--b)"
					/>
				</g>
				<g transform="rotate(4 19 7)">
					<path
						d="M17.2 4.8A1.4 1.4 0 0 1 18.6 3.4L20 3.4A1.4 1.4 0 0 1 21.4 4.8L21.4 9.4A1.4 1.4 0 0 1 20 10.8L18.6 10.8A1.4 1.4 0 0 1 17.2 9.4Z"
						fill="var(--b)"
					/>
				</g>
			</>
		)
	},
	{
		id: "adobe-animate",
		names: ["adobe animate"],
		petals: "eight",
		colors: ["#ffa0a8", "#e6434f", "#7a1820"],
		symbol: (
			<>
				<path d="M2.6 19 7 5.5l4.4 13.5M4.5 14.4h5" {...line(2.2)} />
				<path d="M14 19V9.8M14 13.2c0-2 1.2-3.4 3.2-3.4 2 0 3.3 1.3 3.3 3.5V19" {...line(2.2)} />
			</>
		)
	}
];
