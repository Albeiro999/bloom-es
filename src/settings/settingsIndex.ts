import { keywordScore, match, type Range } from "../search/rank";
import type { SettingsTab } from "./types";

/** Something the search of Settings can take you to. */
export interface SettingsEntry {
	tab: SettingsTab;
	/** The data-preview-id of its row; none for the tab itself. */
	previewId?: string;
	/** i18n key of the row's title. */
	label: string;
	/** i18n key of what it does. */
	desc?: string;
	/** What else people call it, in Spanish and English, without accents. */
	words: string;
}

const row = (
	tab: SettingsTab,
	previewId: string | undefined,
	label: string,
	desc: string | undefined,
	words: string
): SettingsEntry => ({ tab, previewId, label, desc, words });

/** Every tab and every row. tests/settingsIndex.test.ts compares it with the tabs. */
// oxfmt-ignore
export const SETTINGS_INDEX: readonly SettingsEntry[] = [
	row("whatsnew", undefined, "settings.tabs.whatsnew", "settings.plus.whatsNewCopy", "nuevo cambios version funciones news changelog"),
	row("general", undefined, "settings.tabs.general", "ui.settings.theEssentialsForHowBloomStartsAndRuns", ""),
	row("appearance", undefined, "settings.tabs.appearance", "ui.settings.makeEverySurfaceFeelAtHomeOnYourDesktop", "aspecto colores personalizar look"),
	row("notch", undefined, "settings.tabs.notch", "ui.settings.chooseWhatAppearsAtTheTopOfYourScreen", "notch island isla"),
	row("dock", undefined, "settings.tabs.dock", "ui.settings.shapeTheTaskbarReplacementAroundYourWorkflow", "barra tareas taskbar"),
	row("overlays", undefined, "settings.tabs.overlays", "ui.settings.keepQuickControlsVisibleOnlyWhenYouNeedThem", "superposiciones hud overlays"),
	row("tools", undefined, "settings.tabs.tools", "settings.plus.tools.copy", "integraciones conexiones integrations"),
	row("about", undefined, "settings.tabs.about", "ui.settings.versionUpdatesAndYourSettingsData", "informacion creditos licencia"),

	row("general", "language", "settings.general.language", "settings.general.languageDesc", "lengua espanol ingles frances language traduccion"),
	row("general", "launch-at-login", "settings.general.launchAtLogin", "settings.general.launchAtLoginDesc", "arranque iniciar encender startup"),
	row("general", "24-hour-time", "settings.general.time24h", "settings.general.time24hDesc", "hora reloj am pm clock"),
	row("general", "low-battery-alert", "settings.general.lowBattery", "settings.plus.lowBatteryDesc", "aviso porcentaje carga battery"),
	row("general", "update-indicator", "settings.general.updateIndicator", "settings.general.updateIndicatorDesc", "actualizaciones aviso update punto verde"),
	row("general", "hide-from-capture", "settings.general.hideFromCapture", "settings.general.hideFromCaptureDesc", "ocultar compartir pantalla grabar captura privacidad hide screen share recording"),
	row("general", "battery-saver-auto", "settings.general.batterySaver", "settings.general.batterySaverDesc", "ahorro bateria energia rendimiento battery saver power"),
	row("general", "automatic-profiles", "settings.general.profiles", "settings.plus.profiles.desc", "reglas horario trabajo casa juegos profiles games"),
	row("general", "welcome-to-bloom", "settings.plus.setup.title", "settings.plus.setup.desc", "bienvenida guia tutorial ayuda"),
	row("general", "restart-bloom", "settings.general.restart", "settings.general.restartDesc", "reinicio restart"),
	row("general", "reset-to-defaults", "settings.general.reset", "settings.general.resetDesc", "borrar fabrica defecto original reset"),
	row("general", "quit-bloom", "settings.general.quit", "settings.general.quitDesc", "cerrar apagar exit"),

	row("appearance", "themes", "settings.themes.title", "settings.themes.desc", "tema color bolivia salar uyuni illimani titicaca yungas laguna colorada tiwanaku theme"),
	row("appearance", "theme-mode", "settings.plus.look.mode", "settings.plus.look.modeDesc", "tema oscuro claro noche dia theme dark light"),
	row("appearance", "custom-theme-color", "settings.plus.look.color", "settings.plus.look.colorDesc", "acento tono propio personalizado accent"),
	row("appearance", "color-saturation", "settings.plus.look.saturation", "settings.plus.look.saturationDesc", "saturacion color saturation"),
	row("appearance", "background-brightness", "settings.plus.look.brightness", "settings.plus.look.brightnessDesc", "brillo luminosidad fondo brightness"),
	row("appearance", "background-opacity", "settings.plus.look.opacity", "settings.plus.look.opacityDesc", "transparencia transparente fondo opacity"),
	row("appearance", "background-blur", "settings.plus.look.blur", "settings.plus.look.blurDesc", "desenfoque borroso transparencia blur glass"),
	row("appearance", "background-animated", "settings.plus.look.animated", "settings.plus.look.animatedDesc", "aurora pulso movimiento animaciones animated animations"),
	row("appearance", "edge-shine", "settings.plus.look.shine", "settings.plus.look.shineDesc", "borde reflejo contorno luz edge"),
	row("appearance", "screen-corners", "settings.plus.look.corners", "settings.plus.look.cornersDesc", "redondas monitor corners"),
	row("appearance", "ui-font-scale", "settings.plus.look.size", "settings.plus.look.sizeDesc", "escala zoom letra grande pequeno texto scale font"),

	row("notch", "notch-behavior", "settings.notch.behavior", undefined, "comportamiento mostrar ocultar fijo inteligente oculto esconder hide"),
	row("notch", "peek-delay", "settings.notch.peekDelay", "settings.plus.peekDelayDesc", "retraso espera demora tiempo delay"),
	row("notch", "default-panel", "settings.plus.opening.title", "settings.plus.opening.desc", "predeterminado inicial ultimo recordar clic default"),
	row("notch", "notch-wheel", "settings.notch.wheel", "settings.notch.wheelDesc", "rueda raton mouse gestos desplazar volumen paneles scroll wheel gestures"),
	row("notch", "status-widgets", "settings.plus.widgets.title", undefined, "widgets cpu ram memoria disco red bateria clima temperatura"),
	row("notch", "status-always", "settings.plus.widgets.always", "settings.plus.widgets.alwaysDesc", "siempre fecha dia bateria clima reloj cerrada always date"),
	row("notch", "privacy-dot", "settings.plus.privacy.title", "settings.plus.privacy.desc", "seguridad espia naranja verde privacy"),
	row("notch", "offline-badge", "settings.notch.offlineBadge", "settings.notch.offlineBadgeDesc", "internet sin conexion red cable offline network"),
	row("notch", "notices", "settings.notch.notices", "settings.notch.noticesDesc", "avisos notificaciones cargador bateria dispositivos musica mayus silenciar notices alerts charger caps lock"),
	row("notch", "calendar-timer", "settings.notch.calendar", "settings.notch.calendarDesc", "fecha dia agenda calendar"),
	row("notch", "notch-timer", "settings.notch.timer", "settings.notch.timerDesc", "pomodoro cronometro cuenta regresiva alarma timer"),
	row("notch", "timer-sound", "settings.notch.timerSound", "settings.notch.timerSoundDesc", "alarma aviso recordatorio temporizador sound"),
	row("notch", "day-greeting", "settings.plus.day.title", "settings.plus.day.desc", "saludo buenos dias manana resumen clima recordatorios greeting morning"),
	row("notch", "monday-first-calendar", "ui.notchTab.mondayFirstCalendar", undefined, "lunes domingo semana monday"),
	row("notch", "command-center", "ui.notchTab.commandCenter", "ui.notchTab.quickTogglesWiFiAndBluetooth", "volumen brillo wifi internet control center"),
	row("notch", "control-buttons", "settings.plus.controls.title", undefined, "ordenar concentracion no molestar ahorro microfono captura bloquear oscuro despierta buttons do not disturb"),
	row("notch", "system-panel", "ui.notchTab.system", "ui.notchTab.systemPanelDesc", "cpu ram rendimiento monitor system"),
	row("notch", "connected-devices", "ui.notchTab.connectedDevices", "ui.notchTab.batteriesAndAudioOfYourConnectedDevices", "auriculares mouse bluetooth usb bateria devices"),
	row("notch", "music-mode", "settings.notch.music", "settings.notch.musicDesc", "cancion reproductor spotify youtube music"),
	row("notch", "media-layout", "settings.notch.mediaLayout", undefined, "reproductor musica caratula clasico compacto layout"),
	row("notch", "compact-mode", "settings.notch.compact", "settings.notch.compactDesc", "musica cancion cerrada compact"),
	row("notch", "visualizer", "settings.notch.visualizer", "settings.notch.visualizerDesc", "barras ondas audio musica visualizer"),
	row("notch", "synced-lyrics", "settings.plus.lyrics.title", "settings.plus.lyrics.desc", "cancion karaoke cantar musica lyrics"),
	row("notch", "ambient-glow", "settings.notch.glow", "settings.notch.glowDesc", "luz resplandor ambiente musica glow"),
	row("notch", "glow-color", "settings.plus.glow.color", "settings.notch.glow", "luz caratula fondo pantalla glow"),
	row("notch", "glow-reactive", "settings.notch.glowReactive", "settings.notch.glowReactiveDesc", "luz musica ritmo latir glow"),
	row("notch", "glow-always", "settings.notch.glowAlways", "settings.notch.glow", "luz siempre glow"),
	row("notch", "compact-glow", "settings.notch.compactGlow", "settings.notch.compactGlowDesc", "luz caratula glow"),
	row("notch", "notch-weather-panel", "settings.plus.weather.panel", "settings.plus.weather.desc", "tiempo pronostico lluvia temperatura weather"),
	row("notch", "weather-city", "settings.plus.weather.city", "settings.plus.weather.cityFor", "clima tiempo ubicacion lugar city location"),
	row("notch", "weather-my-city", "settings.plus.weather.find", "settings.plus.weather.findDesc", "clima ubicacion automatica ip internet location automatic"),
	row("notch", "weather-unit", "settings.plus.weather.unit", undefined, "celsius fahrenheit temperatura clima unit"),
	row("notch", "weather-wind", "settings.plus.weather.wind", undefined, "viento velocidad millas kilometros metros clima wind speed mph"),

	row("dock", "bloom-dock", "settings.dock.enabled", "settings.dock.enabledDesc", "barra tareas activar apagar taskbar"),
	row("dock", "behavior", "settings.dock.behavior", undefined, "comportamiento mostrar ocultar fijo inteligente oculto esconder barra tareas hide taskbar"),
	row("dock", "peek-delay", "settings.notch.peekDelay", "settings.plus.peekDelayDesc", "retraso espera demora tiempo delay"),
	row("dock", "adaptive-mode", "settings.dock.adaptive", "settings.dock.adaptiveDesc", "ancho maximizada automatico adaptive"),
	row("dock", "icon-style", "settings.dock.iconStyle", "settings.dock.iconStyleDesc", "flor flores petalos simbolo color porcelana noche plata blanco negro icons flower"),
	row("dock", "active-app", "settings.dock.activeStyle", "settings.dock.activeStyleDesc", "activo adelante enfoque foco linea punto pildora luz brillo indicador active focus"),
	row("dock", "start-menu-icon", "settings.dock.startIcon", undefined, "boton menu windows imagen start"),
	row("dock", "dock-lens", "settings.plus.dockLens.title", "settings.plus.dockLens.desc", "aumentar agrandar zoom mac magnifier"),
	row("dock", "icon-only", "settings.dock.iconOnly", "settings.dock.iconOnlyDesc", "fondo sin cuadro only"),
	row("dock", "badges", "settings.dock.badges", "settings.dock.badgesDesc", "no leidos mensajes notificaciones contador numero globos globitos badges"),
	row("dock", "app-separator", "ui.dockTab.appSeparator", "ui.dockTab.showADividerBeforeUnpinnedApps", "linea divisor separator"),
	row("dock", "show-app-previews", "settings.dock.previews", "settings.dock.previewsDesc", "miniaturas ventanas previews thumbnails"),
	row("dock", "dock-live-preview", "settings.dock.livePreview", "settings.dock.livePreviewDesc", "miniaturas video en vivo movimiento live previews thumbnails"),
	row("dock", "dock-live-peek", "settings.dock.livePeek", "settings.dock.livePeekDesc", "ver ventana tamano real asomar peek full size"),
	row("dock", "dock-flash-alerts", "settings.dock.flashAlerts", "settings.dock.flashAlertsDesc", "parpadea llama aviso atencion naranja flash attention blink"),
	row("dock", "dock-jumplist", "settings.dock.jumplist", "settings.dock.jumplistDesc", "recientes archivos clic derecho jump list recent files"),
	row("dock", "dock-middle-click", "settings.dock.middleClick", undefined, "boton del medio rueda cerrar ventana nueva middle click"),
	row("dock", "dock-wheel-volume", "settings.dock.wheelVolume", "settings.dock.wheelVolumeDesc", "rueda mouse sonido audio scroll wheel volume"),
	row("dock", "show-background-apps", "ui.dockTab.showBackgroundApps", "ui.dockTab.keepAppsInTheDockWhenTheyCloseToThe", "segundo plano programas background"),
	row("dock", "show-hidden-icons", "settings.dock.showHiddenIcons", "settings.dock.showHiddenIconsDesc", "bandeja sistema flecha tray"),
	row("dock", "win-number-shortcuts", "settings.dock.winNumber", "settings.dock.winNumberDesc", "atajos teclado numeros windows shortcuts"),
	row("dock", "dock-groups", "settings.dock.groups", "settings.dock.groupsDesc", "abrir varias programas juntas groups"),
	row("dock", "task-view", "ui.dock.taskView", "ui.dockTab.showTheTaskViewButtonBesideStart", "escritorios virtuales ventanas desktops"),
	row("dock", "dock-extras", "ui.dockTab.dockExtras", "ui.dockTab.showDrivesFoldersAndTheRecycleBinBesideTheApps", "carpetas unidades papelera extras"),
	row("dock", "drives", "ui.dockTab.drives", "ui.dockTab.fixedRemovableAndConnectedNetworkDrives", "discos usb pendrive red drives"),
	row("dock", "recycle-bin", "ui.dockTab.recycleBin", undefined, "reciclaje vaciar basura trash"),
	row("dock", "special-folders", "ui.dockTab.specialFolders", undefined, "escritorio descargas documentos imagenes musica videos folders"),
	row("dock", "custom-folders", "ui.dockTab.customFolders", "ui.dockTab.addAnyFolderToTheExtrasSection", "agregar propia folders"),
	row("dock", "folder-stack", "settings.dock.folderStack", "settings.dock.folderStackDesc", "pila stack fan"),

	row("overlays", "volume-hud", "settings.overlays.volume", "settings.overlays.volumeDesc", "sonido audio barra volume"),
	row("overlays", "volume-position", "settings.overlays.position", "settings.overlays.volume", "volumen lado izquierda derecha side"),
	row("overlays", "volume-edge-hover", "settings.overlays.volumeEdge", "settings.overlays.volume", "borde puntero mouse edge"),
	row("overlays", "brightness-hud", "settings.overlays.brightness", "settings.overlays.brightnessDesc", "pantalla monitor barra brightness"),
	row("overlays", "brightness-position", "settings.overlays.position", "settings.overlays.brightness", "brillo lado izquierda derecha side"),
	row("overlays", "brightness-edge-hover", "settings.overlays.brightnessEdge", "settings.overlays.brightness", "borde puntero mouse edge"),
	row("overlays", "overlay-edge-delay", "settings.overlays.edgeDelay", "settings.overlays.edgeDelayDesc", "retraso espera demora borde volumen brillo delay edge"),

	row("tools", "search-enabled", "settings.plus.search.title", "settings.plus.search.desc", "buscar lanzador spotlight raycast search launcher"),
	row("tools", "search-hotkey", "settings.plus.search.hotkey", "settings.plus.search.hotkeyDesc", "tecla teclado alt espacio buscador shortcut"),
	row("tools", "search-files", "settings.plus.search.files", "settings.plus.search.filesDesc", "carpetas buscador files"),
	row("tools", "search-url", "settings.plus.search.url", "settings.plus.search.urlDesc", "buscador propio direccion baidu naver yandex ecosia engine address"),
	row("tools", "search-engine", "settings.plus.search.engine", undefined, "google bing duckduckgo brave internet navegador buscador"),
	row("tools", "reminders", "settings.plus.reminders.title", "settings.plus.reminders.desc", "avisos tareas alarma recordar repetir todos los dias cada semana mes diario pastilla cumpleanos reminders"),
	row("tools", "notes", "settings.notch.notes", "settings.notch.notesDesc", "anotar apuntes texto notes"),
	row("tools", "clipboard", "settings.notch.clipboard", "settings.notch.clipboardDesc", "copiar pegar historial clipboard"),
	row("tools", "clipboard-persist", "settings.notch.clipboardPersist", "settings.notch.clipboardPersistDesc", "portapapeles guardar clipboard"),
	row("tools", "captures", "settings.plus.captures.title", "settings.plus.captures.desc", "recorte foto imagen ocr screenshot"),
	row("tools", "transfers", "settings.notch.transfers", "settings.notch.transfersDesc", "descargas copias progreso downloads"),
	row("tools", "keep-items", "ui.notchTab.keepItems", "ui.notchTab.keepShelfItemsAfterBloomCloses", "archivos guardar shelf"),
	row("tools", "agent-alerts", "agentIntegrations.group", "agentIntegrations.description", "claude code codex opencode ia programar agents"),

	row("about", "about-check", "settings.plus.about.check", "settings.plus.about.checkDesc", "actualizar actualizacion descargar update"),
	row("about", "about-download", "settings.plus.about.releases", "settings.plus.about.releasesDesc", "descargar cambios github releases"),
	row("about", "about-privacy", "settings.privacy.title", "settings.privacy.desc", "datos telemetria creditos licencia open meteo geonames lrclib inter privacidad telemetry credits"),
	row("about", "about-support", "settings.plus.about.report", "settings.plus.about.reportDesc", "ayuda problema error diagnostico support"),
	row("about", "export-settings", "settings.about.export", "settings.about.exportDesc", "respaldo copia seguridad guardar backup"),
	row("about", "import-settings", "settings.about.import", "settings.about.importDesc", "respaldo copia seguridad restaurar cargar backup"),
	row("about", "full-backup", "settings.about.backup.title", "settings.about.backup.desc", "todo completa otra pc mudar migrar iconos fijados notas full copy move transfer")
];

export interface SettingsHit {
	entry: SettingsEntry;
	label: string;
	desc: string;
	/** The letters of the label that match. */
	lit: Range[];
}

export interface SettingsGroup {
	tab: SettingsTab;
	hits: SettingsHit[];
}

/** What it does counts less than its name or what it is also called. */
const DESC_WEIGHT = 0.7;
/** Letters scattered along a name: only when nothing better was found. */
const LOOSE = 0.4;

/** What people write around the name of a setting: "cómo cambiar el idioma". */
const AROUND =
	/(?<=^|\s)(?:c[oó]mo|cambiar|poner|quitar|elegir|activar|desactivar|el|la|los|las|de|del|en|how|to|change|turn|on|off|the|of|in)(?=\s)/gi;

/** The settings that match, best first, gathered by tab. */
export function findSettings(
	text: string,
	translate: (key: string) => string,
	limit = 8
): SettingsGroup[] {
	const query = text.replace(AROUND, " ").trim() || text;
	const found = SETTINGS_INDEX.map((entry) => {
		const label = translate(entry.label);
		const desc = entry.desc ? translate(entry.desc) : "";
		const own = match(query, label);
		const known = `${label} ${entry.words} ${translate(`settings.tabs.${entry.tab}`)}`;
		const score = Math.max(
			own.score,
			keywordScore(query, known),
			DESC_WEIGHT * keywordScore(query, `${known} ${desc}`)
		);
		return { score, hit: { entry, label, desc, lit: own.ranges } };
	});
	const best = Math.max(...found.map(({ score }) => score));
	const hits = found
		.filter(({ score }) => score > (best > LOOSE ? LOOSE : 0))
		.sort((a, b) => b.score - a.score)
		.slice(0, limit);
	const groups = new Map<SettingsTab, SettingsHit[]>();
	for (const { hit } of hits) {
		groups.set(hit.entry.tab, [...(groups.get(hit.entry.tab) ?? []), hit]);
	}
	return [...groups].map(([tab, list]) => ({ tab, hits: list }));
}
