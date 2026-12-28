import { withSymbols } from "../symbols";

export const office = withSymbols("office", [
	{
		id: "word",
		names: ["word", "microsoft word"],
		exe: ["winword"],
		petals: "clover",
		colors: ["#6cb8ff", "#1a5bb8"]
	},
	{
		id: "excel",
		names: ["excel", "microsoft excel"],
		exe: ["excel"],
		petals: "clover",
		colors: ["#6fd69a", "#1b7f47"]
	},
	{
		id: "powerpoint",
		names: ["powerpoint", "microsoft powerpoint"],
		exe: ["powerpnt"],
		petals: "clover",
		colors: ["#ffb07a", "#c8421d"]
	},
	{
		id: "access",
		names: ["=access", "microsoft access"],
		exe: ["msaccess"],
		petals: "clover",
		colors: ["#ff8fa3", "#a4262c"]
	},
	{
		id: "onenote",
		names: ["onenote", "microsoft onenote"],
		exe: ["onenote", "onenoteim"],
		petals: "seven",
		colors: ["#d6b4ff", "#6b2fb8"]
	},
	{
		id: "publisher",
		names: ["=publisher", "microsoft publisher"],
		exe: ["mspub"],
		petals: "clover",
		colors: ["#8ff0e2", "#0f7c7c"]
	},
	{
		id: "visio",
		names: ["visio", "microsoft visio"],
		exe: ["visio"],
		petals: "clover",
		colors: ["#8cc8ff", "#3b43c4"]
	},
	{
		id: "project",
		names: ["=project", "microsoft project"],
		exe: ["winproj"],
		petals: "clover",
		colors: ["#9cf0ad", "#1f7a43"]
	},
	{
		id: "onedrive",
		names: ["onedrive", "microsoft onedrive"],
		exe: ["onedrive"],
		petals: "clover",
		colors: ["#9be0ff", "#1378d8"]
	},
	{
		id: "sharepoint",
		names: ["sharepoint", "microsoft sharepoint"],
		exe: ["sharepoint"],
		petals: "clover",
		colors: ["#8ff2dc", "#03787c"]
	},
	{
		id: "google-drive",
		names: ["google drive"],
		exe: ["googledrivesync"],
		petals: "clover",
		colors: ["#7ad8ff", "#1a73e8"]
	},
	{
		id: "google-docs",
		names: ["google docs", "google documentos", "documentos de google"],
		petals: "clover",
		colors: ["#8dc2ff", "#1a73e8"]
	},
	{
		id: "google-sheets",
		names: ["google sheets", "hojas de calculo de google"],
		petals: "clover",
		colors: ["#8cf0b0", "#0a8a46"]
	},
	{
		id: "google-slides",
		names: ["google slides", "presentaciones de google"],
		petals: "five",
		colors: ["#ffe08a", "#f4b400"],
		ink: "#5c4300"
	},
	{
		id: "google-calendar",
		names: ["google calendar", "calendario de google"],
		petals: "clover",
		colors: ["#a8c8ff", "#1a73e8"]
	},
	{
		id: "google-keep",
		names: ["google keep"],
		petals: "daisy",
		colors: ["#ffe68a", "#f9ab00"],
		ink: "#5c4300"
	},
	{
		id: "notion",
		names: ["notion"],
		exe: ["notion"],
		petals: "clover",
		colors: ["#8d95a5", "#2a2e37"]
	},
	{
		id: "obsidian",
		names: ["obsidian"],
		exe: ["obsidian"],
		petals: "seven",
		colors: ["#c8b0ff", "#6a46c4"]
	},
	{
		id: "todoist",
		names: ["todoist"],
		exe: ["todoist"],
		petals: "clover",
		colors: ["#ff9c8c", "#db4035"]
	},
	{
		id: "trello",
		names: ["trello"],
		exe: ["trello"],
		petals: "six",
		colors: ["#8ccbff", "#0067b8"]
	},
	{
		id: "evernote",
		names: ["evernote"],
		exe: ["evernote"],
		petals: "seven",
		colors: ["#a6f0a0", "#1f9d55"]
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
		colors: ["#ff8f80", "#c81e1e"]
	},
	{
		id: "foxit",
		names: ["foxit", "foxit reader", "foxit pdf"],
		exe: ["foxitreader", "foxitpdfreader"],
		petals: "six",
		colors: ["#ffc27a", "#f2651c"]
	},
	{
		id: "sumatra-pdf",
		names: ["sumatra", "sumatra pdf"],
		exe: ["sumatrapdf"],
		petals: "clover",
		colors: ["#9ad8ff", "#2b6cb0"]
	},
	{
		id: "libreoffice",
		names: ["libreoffice", "libre office"],
		exe: ["soffice"],
		petals: "clover",
		colors: ["#a0e8c0", "#15a06a"]
	},
	{
		id: "libreoffice-writer",
		names: ["libreoffice writer"],
		exe: ["swriter"],
		petals: "clover",
		colors: ["#8ccbff", "#1c5fb8"]
	},
	{
		id: "libreoffice-calc",
		names: ["libreoffice calc"],
		exe: ["scalc"],
		petals: "clover",
		colors: ["#9fe9aa", "#127a33"]
	},
	{
		id: "libreoffice-impress",
		names: ["libreoffice impress"],
		exe: ["simpress"],
		petals: "clover",
		colors: ["#ffc27a", "#d9531e"]
	},
	{
		id: "wps-office",
		names: ["wps office", "wps"],
		exe: ["wps", "wpsoffice"],
		petals: "clover",
		colors: ["#ff8a80", "#c8102e"]
	},
	{
		id: "onlyoffice",
		names: ["onlyoffice", "only office"],
		exe: ["desktopeditors"],
		petals: "ten",
		colors: ["#ffb38a", "#e05a1e"]
	},
	{
		id: "logseq",
		names: ["logseq"],
		exe: ["logseq"],
		petals: "six",
		colors: ["#9ddcff", "#2b78c8"]
	},
	{
		id: "asana",
		names: ["asana"],
		exe: ["asana"],
		petals: "seven",
		colors: ["#ff9ab4", "#f0506e"]
	},
	{
		id: "clickup",
		names: ["clickup", "click up"],
		exe: ["clickup"],
		petals: "six",
		colors: ["#b69cff", "#6c4cf5"]
	},
	{ id: "anki", names: ["anki"], exe: ["anki"], petals: "clover", colors: ["#8fd4ff", "#1f6fb8"] },
	{
		id: "zotero",
		names: ["zotero"],
		exe: ["zotero"],
		petals: "five",
		colors: ["#ff9a92", "#c62828"]
	},
	{
		id: "calibre",
		names: ["calibre"],
		exe: ["calibre"],
		petals: "seven",
		colors: ["#a8e88a", "#3a8d17"]
	},
	{
		id: "kindle",
		names: ["kindle", "amazon kindle"],
		exe: ["kindle"],
		petals: "clover",
		colors: ["#9fc4ff", "#2f5fb3"]
	},
	{
		id: "dropbox",
		names: ["dropbox"],
		exe: ["dropbox"],
		petals: "eight",
		colors: ["#8ac6ff", "#0061ff"]
	},
	{
		id: "mega",
		names: ["=mega", "megasync"],
		exe: ["megasync"],
		petals: "six",
		colors: ["#ff9a9a", "#d50000"]
	}
]);
