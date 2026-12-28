import { withSymbols } from "../symbols";

export const system = withSymbols("system", [
	{
		id: "explorer",
		names: ["explorador de archivos", "file explorer", "explorer"],
		petals: "six",
		colors: ["#ffd35c", "#ee960a"]
	},
	{
		id: "notepad",
		names: ["bloc de notas", "notepad"],
		petals: "clover",
		colors: ["#7fd8f0", "#2a93b8"]
	},
	{
		id: "settings",
		names: ["=configuracion", "=settings", "configuracion de windows", "windows settings"],
		exe: ["systemsettings"],
		petals: "ten",
		colors: ["#9fb0c8", "#4d5f7c"]
	},
	{
		id: "bloom-settings",
		names: ["ajustes de bloom", "bloom settings"],
		petals: "ten",
		colors: ["#c4b5ff", "#6a4ae0"]
	},
	{
		id: "terminal",
		names: ["windows terminal", "terminal de windows", "=terminal"],
		petals: "seven",
		colors: ["#6c7685", "#2b3340"]
	},
	{
		id: "powershell",
		names: ["windows powershell", "powershell", "pwsh"],
		petals: "five",
		colors: ["#6cb8f5", "#1b5fb8"]
	},
	{
		id: "cmd",
		names: ["simbolo del sistema", "command prompt", "=cmd"],
		petals: "clover",
		colors: ["#8d95a5", "#2a2e37"]
	},
	{
		id: "taskmgr",
		names: ["administrador de tareas", "task manager", "taskmgr"],
		petals: "eight",
		colors: ["#7fd4ff", "#0a5cb0"]
	},
	{
		id: "regedit",
		names: ["editor del registro", "registry editor", "regedit"],
		petals: "six",
		colors: ["#a7b8e8", "#4657a8"]
	},
	{
		id: "control-panel",
		names: ["panel de control", "control panel"],
		petals: "daisy",
		colors: ["#8fdcff", "#1778c8"]
	},
	{
		id: "calc",
		names: ["calculadora", "calculator", "=calc"],
		petals: "seven",
		colors: ["#b4bfd0", "#5b6880"]
	},
	{
		id: "paint",
		names: ["=paint", "mspaint", "paint 3d", "pintura de windows"],
		petals: "daisy",
		colors: ["#ffb3c7", "#e0557a"]
	},
	{
		id: "snipping-tool",
		names: ["=recortes", "herramienta recortes", "snipping tool", "herramienta de recortes"],
		exe: ["snippingtool"],
		petals: "five",
		colors: ["#c6b2ff", "#7650d9"]
	},
	{
		id: "photos",
		names: ["=fotos", "=photos", "microsoft photos", "fotos de windows"],
		petals: "seven",
		colors: ["#7ceaf0", "#12859c"]
	},
	{
		id: "camera",
		names: ["=camara", "=camera", "camara de windows", "windows camera"],
		petals: "eight",
		colors: ["#8ea3b8", "#3f5063"]
	},
	{
		id: "clock",
		names: ["=reloj", "=clock", "alarmas y reloj", "alarms and clock", "reloj de windows"],
		petals: "six",
		colors: ["#ffb199", "#e5603a"]
	},
	{
		id: "calendar",
		names: ["=calendario", "calendario de windows", "windows calendar"],
		petals: "clover",
		colors: ["#9ec5ff", "#3a6fd8"]
	},
	{
		id: "weather",
		names: ["el tiempo", "=weather", "clima de windows"],
		exe: [],
		petals: "sun",
		colors: ["#8fd8ff", "#2f86e0"]
	},
	{
		id: "maps",
		names: ["=mapas", "=maps", "mapas de windows", "windows maps"],
		petals: "ten",
		colors: ["#7fe0a0", "#22a05b"]
	},
	{
		id: "store",
		names: ["microsoft store", "=store", "tienda de microsoft", "windows store"],
		petals: "daisy",
		colors: ["#8cc8ff", "#2a6fd1"]
	},
	{
		id: "sticky-notes",
		names: ["notas rapidas", "sticky notes", "notas adhesivas"],
		petals: "five",
		colors: ["#ffe98a", "#f2b705"],
		ink: "#5a4300"
	},
	{
		id: "to-do",
		names: ["microsoft to do", "=todo"],
		petals: "seven",
		colors: ["#7aa8ff", "#2c5fd6"]
	},
	{
		id: "phone-link",
		names: ["enlace movil", "phone link", "tu telefono", "your phone"],
		petals: "seven",
		colors: ["#b9a7ff", "#6a4fd6"]
	},
	{
		id: "quick-assist",
		names: ["asistencia rapida", "quick assist"],
		exe: ["quickassist"],
		petals: "clover",
		colors: ["#62d6ff", "#0b5fc0"]
	},
	{
		id: "remote-desktop",
		names: ["conexion a escritorio remoto", "remote desktop", "mstsc"],
		exe: ["mstsc"],
		petals: "six",
		colors: ["#a5d8f0", "#3a94c2"]
	},
	{
		id: "windows-security",
		names: ["seguridad de windows", "windows security", "windows defender"],
		petals: "clover",
		colors: ["#7ee2a8", "#18a058"]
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
		colors: ["#ff9aa8", "#d63a4f"]
	},
	{
		id: "magnifier",
		names: ["lupa de windows", "windows magnifier", "magnifier"],
		exe: ["magnify"],
		petals: "ten",
		colors: ["#c6d2ff", "#4f63d6"]
	},
	{
		id: "character-map",
		names: ["mapa de caracteres", "character map", "=charmap"],
		exe: ["charmap"],
		petals: "eight",
		colors: ["#bac6d6", "#54667f"]
	},
	{
		id: "disk-cleanup",
		names: ["liberador de espacio en disco", "limpieza de disco", "disk cleanup"],
		exe: ["cleanmgr"],
		petals: "clover",
		colors: ["#9be8c4", "#2aa173"]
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
		colors: ["#a8c8ff", "#4a6fd0"]
	},
	{
		id: "device-manager",
		names: ["administrador de dispositivos", "device manager"],
		exe: ["devmgmt"],
		petals: "six",
		colors: ["#b8c6d6", "#55708f"]
	},
	{
		id: "services",
		names: ["servicios de windows", "windows services", "=servicios", "=services"],
		petals: "daisy",
		colors: ["#94e0d6", "#1f8c86"]
	},
	{
		id: "event-viewer",
		names: ["visor de eventos", "event viewer"],
		exe: ["eventvwr"],
		petals: "ten",
		colors: ["#e0b8ff", "#8a4fd0"]
	},
	{
		id: "resource-monitor",
		names: ["monitor de recursos", "resource monitor"],
		exe: ["resmon"],
		petals: "eight",
		colors: ["#8ff0c0", "#1fa77a"]
	},
	{
		id: "task-scheduler",
		names: ["programador de tareas", "task scheduler"],
		exe: ["taskschd"],
		petals: "five",
		colors: ["#ffd29a", "#e8842e"]
	},
	{
		id: "system-information",
		names: ["informacion del sistema", "system information", "msinfo32"],
		petals: "seven",
		colors: ["#9fd0ff", "#3f7fd6"]
	},
	{ id: "wordpad", names: ["wordpad"], petals: "clover", colors: ["#b3d7ff", "#3a7bd5"] },
	{
		id: "on-screen-keyboard",
		names: ["teclado en pantalla", "on screen keyboard", "osk"],
		petals: "six",
		colors: ["#b6bdcb", "#4c5569"]
	},
	{
		id: "narrator",
		names: ["=narrador", "=narrator", "narrador de windows"],
		petals: "eight",
		colors: ["#ffb0e0", "#c8438a"]
	},
	{
		id: "feedback-hub",
		names: ["centro de opiniones", "feedback hub", "centro de comentarios"],
		petals: "ten",
		colors: ["#9af0e0", "#2a9f96"]
	},
	{
		id: "get-help",
		names: ["obtener ayuda", "get help", "ayuda de windows"],
		petals: "seven",
		colors: ["#8fd0ff", "#2a84d0"]
	},
	{
		id: "tips",
		names: ["=sugerencias", "=tips", "consejos de windows"],
		petals: "clover",
		colors: ["#fff0a0", "#f5c033"],
		ink: "#5a4300"
	},
	{
		id: "get-started",
		names: ["=introduccion", "get started", "primeros pasos"],
		petals: "ten",
		colors: ["#ffc3e0", "#e0559a"]
	},
	{
		id: "news",
		names: ["=noticias", "=news", "microsoft news", "noticias de microsoft"],
		petals: "six",
		colors: ["#ff9a9a", "#d63f3f"]
	},
	{ id: "bing", names: ["bing"], petals: "eight", colors: ["#8ee6ff", "#0f8fb8"] },
	{
		id: "family",
		names: ["microsoft family safety", "family safety", "seguridad familiar"],
		petals: "clover",
		colors: ["#ffd6a0", "#e8843a"]
	},
	{
		id: "print",
		names: ["cola de impresion", "print queue", "impresoras y escaneres", "printers and scanners"],
		petals: "eight",
		colors: ["#b9c6d8", "#51617c"]
	},
	{
		id: "scan",
		names: ["fax y escaner", "fax and scan", "windows fax and scan"],
		petals: "ten",
		colors: ["#93d9b5", "#1f7d5a"]
	},
	{
		id: "run",
		names: ["=ejecutar", "=run", "cuadro ejecutar", "run dialog"],
		petals: "six",
		colors: ["#a0a8b8", "#48506a"]
	},
	{
		id: "search",
		names: ["=buscar", "=search", "buscar en windows", "windows search"],
		petals: "seven",
		colors: ["#b9c5d8", "#55637e"]
	},
	{ id: "drive", names: ["=disco local"], petals: "ten", colors: ["#bcc8d8", "#5a6a85"] },
	{ id: "folder", names: ["=documentos"], petals: "clover", colors: ["#c4d9ff", "#4a86e0"] },
	{ id: "custom-folder", names: ["=carpeta"], petals: "five", colors: ["#ffc0dc", "#e0508a"] },
	{
		id: "recycle-bin",
		names: ["papelera de reciclaje", "recycle bin"],
		petals: "eight",
		colors: ["#9ff0c4", "#1d9a68"]
	}
]);
