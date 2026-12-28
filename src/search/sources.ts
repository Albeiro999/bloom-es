// Fixed sources of the search: pages of Windows Settings, quick actions and web
// engines. The names are translated (notch.search.pages.<id> and
// notch.search.actions.<id>); the words here are what else people may type to
// find them, in Spanish and English, without accents. None that names files too
// ("foto", "video"): these results go before them.

export interface SettingsPage {
	id: string;
	/** What comes after ms-settings: */
	page: string;
	words: string;
}

const page = (id: string, address: string, words: string): SettingsPage => ({
	id,
	page: address,
	words
});

export const SETTINGS_PAGES: readonly SettingsPage[] = [
	page(
		"display",
		"display",
		"monitor brillo escala resolucion hz brightness scale resolution screen"
	),
	page("nightLight", "nightlight", "noche calido filtro azul blue warm filter"),
	page("graphics", "display-advancedgraphics", "gpu tarjeta grafica rendimiento card performance"),
	page(
		"sound",
		"sound",
		"audio volumen parlantes altavoces auriculares audifonos volume speakers headphones"
	),
	page("mixer", "apps-volume", "audio sonido por programa sound per app"),
	page(
		"notifications",
		"notifications",
		"avisos alertas no molestar banners do not disturb alerts"
	),
	page(
		"power",
		"powersleep",
		"suspender suspension dormir apagar pantalla ahorro sleep saver screen"
	),
	page("storage", "storagesense", "disco espacio liberar limpiar lleno disk space cleanup full"),
	page("clipboard", "clipboard", "copiar pegar historial copy paste history"),
	page("about", "about", "especificaciones procesador ram memoria version specs memory"),
	page(
		"bluetooth",
		"bluetooth",
		"auriculares audifonos conectar emparejar control headphones pair connect"
	),
	page("printers", "printers", "imprimir escanear print scan"),
	page("mouse", "mousetouchpad", "raton puntero cursor velocidad pointer speed"),
	page("touchpad", "devices-touchpad", "gestos trackpad gestures"),
	page("typing", "typing", "autocorreccion escribir sugerencias autocorrect suggestions"),
	page("network", "network-status", "conexion datos uso connection data usage"),
	page("wifi", "network-wifi", "wifi internet red redes inalambrica wireless network"),
	page("ethernet", "network-ethernet", "cable internet red lan network"),
	page("vpn", "network-vpn", "red privada private network"),
	page("hotspot", "network-mobilehotspot", "zona wifi punto acceso red celular share phone"),
	page("airplane", "network-airplanemode", "vuelo flight"),
	page("background", "personalization-background", "wallpaper escritorio desktop"),
	page("colors", "colors", "acento tema modo oscuro claro accent theme dark light mode"),
	page("lockScreen", "lockscreen", "bloquear"),
	page("start", "personalization-start", "anclados recomendados pinned recommended"),
	page("taskbar", "taskbar", "iconos alineacion icons alignment"),
	page("fonts", "fonts", "letras tipografias tipos letra typefaces"),
	page("apps", "appsfeatures", "desinstalar aplicaciones quitar uninstall remove programs"),
	page("defaultApps", "defaultapps", "aplicaciones navegador abrir con browser open with programs"),
	page("startup", "startupapps", "arranque encender inicio automatico boot launch"),
	page("account", "yourinfo", "usuario perfil microsoft user profile"),
	page("signIn", "signinoptions", "inicio sesion hello rostro password face fingerprint login"),
	page("dateTime", "dateandtime", "reloj zona horaria clock zone"),
	page("language", "regionlanguage", "teclado distribucion pais formato keyboard layout country"),
	page("gameMode", "gaming-gamemode", "juegos gaming fps games"),
	page("accessibility", "easeofaccess", "lupa narrador contraste magnifier narrator contrast"),
	page("microphone", "privacy-microphone", "privacidad privacy permissions"),
	page("camera", "privacy-webcam", "webcam privacidad privacy permissions"),
	page("location", "privacy-location", "gps privacidad privacy permissions"),
	page("update", "windowsupdate", "actualizar actualizaciones parches updates"),
	page("security", "windowsdefender", "antivirus defender firewall virus"),
	page("recovery", "recovery", "restablecer formatear reset reinstall")
];

/** Something Enter does at once. Its words, as above. */
export const ACTION_WORDS = {
	screenshot: "recortar recorte pantallazo snip capture screen",
	lock: "bloqueo lock pc",
	darkMode: "tema claro oscuro noche theme light dark",
	microphone: "mute mic silencio silenciar activar unmute",
	keepAwake: "dormir suspender cafeina despierta awake sleep caffeine",
	sleep: "dormir suspension reposo sleep suspend",
	signOut: "salir usuario log out logoff",
	restart: "reinicio reboot computadora",
	shutDown: "apagado power off computadora",
	emptyBin: "basura borrar eliminar reciclaje trash recycle delete",
	focusMode: "no molestar enfoque silencio do not disturb",
	bloomSettings: "configuracion opciones preferencias options preferences"
} as const;

/** The panels of the Island. `key`: the setting that turns it on, and whether it is on
 * when nothing is saved. */
export const PANELS = {
	calendar: {
		key: "bloom-calendar-enabled",
		on: true,
		words: "mes fecha dia almanaque month date"
	},
	notes: { key: "bloom-notch-notes-enabled", on: false, words: "apuntes anotar write notas" },
	reminders: { key: "bloom-reminders-enabled", on: false, words: "avisos pendientes tareas tasks" },
	music: { key: "bloom-music-mode-enabled", on: true, words: "cancion reproductor song player" },
	weather: {
		key: "bloom-notch-weather-enabled",
		on: false,
		words: "tiempo pronostico lluvia temperatura forecast rain temperature"
	},
	system: {
		key: "bloom-notch-system-enabled",
		on: false,
		words: "cpu ram memoria procesador disco rendimiento memory performance"
	},
	shelf: { key: null, on: true, words: "archivos bandeja soltar files tray drop" },
	"command-center": {
		key: "bloom-notch-command-center-enabled",
		on: true,
		words: "ajustes rapidos brillo volumen quick settings brightness volume"
	},
	clipboard: {
		key: "bloom-notch-clipboard-enabled",
		on: false,
		words: "copiado copiar pegar historial copied copy paste history"
	}
} as const;
export type PanelId = keyof typeof PANELS;
export const PANEL_IDS = Object.keys(PANELS) as PanelId[];

/** They close every program, so they are asked twice. */
export const CLOSES_ALL: readonly string[] = ["signOut", "restart", "shutDown"];

export type ActionId = keyof typeof ACTION_WORDS;
export const ACTION_IDS = Object.keys(ACTION_WORDS) as ActionId[];

const ENGINES: Record<string, { name: string; url: string }> = {
	google: { name: "Google", url: "https://www.google.com/search?q=" },
	bing: { name: "Bing", url: "https://www.bing.com/search?q=" },
	duckduckgo: { name: "DuckDuckGo", url: "https://duckduckgo.com/?q=" },
	brave: { name: "Brave", url: "https://search.brave.com/search?q=" }
};

/** An address of one's own, with %s where the words go. */
export const isSearchUrl = (url: string) => /^https?:\/\/[^\s/?#]+\/\S*%s\S*$/i.test(url);

/** The chosen web engine, or one's own address; Google when the setting says something else. */
export function webSearch(engine: string, query: string): { engine: string; url: string } {
	const words = encodeURIComponent(query);
	if (isSearchUrl(engine))
		return {
			engine: new URL(engine).hostname.replace(/^www\./, ""),
			url: engine.split("%s").join(words)
		};
	const { name, url } = ENGINES[engine] ?? ENGINES.google;
	return { engine: name, url: url + words };
}

// Every country but the ones that are more often a file: .md, .py, .rs and .sh.
const SITE_ENDINGS =
	"com|net|org|edu|gov|gob|info|biz|dev|app|xyz|online|site|store|shop|blog|cloud|tech|" +
	"a[cdefgilmoqrstuwxz]|b[abdefghijmnorstvwyz]|c[acdfghiklmnoruvwxyz]|d[ejkmoz]|e[ceghrstu]|" +
	"f[ijkmor]|g[adefghilmnpqrstuwy]|h[kmnrtu]|i[delmnoqrst]|j[emop]|k[eghimnprwyz]|" +
	"l[abcikrstuvy]|m[aceghklmnopqrstuvwxyz]|n[acefgilopruz]|om|p[aefghklmnrstw]|qa|r[eouw]|" +
	"s[abcdegiklmnorstuvxyz]|t[cdfghjklmnortvwz]|u[agksyz]|v[aceginu]|w[fs]|y[et]|z[amw]";
const SITE = new RegExp(
	`^(?:https?://\\S+|www\\.\\S+|(?:[\\w-]+\\.)+(?:${SITE_ENDINGS})(?:[/?#]\\S*)?)$`,
	"i"
);

/** "youtube.com" → its address, or null when it is just text. */
export function siteAddress(query: string): string | null {
	if (!SITE.test(query)) return null;
	return /^https?:/i.test(query) ? query : `https://${query}`;
}
