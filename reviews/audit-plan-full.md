# Auditoría completa: Fase 1 (papelera, desenfoque, notas)

**Fecha**: 2026-12-01
**Modo**: rama contra base (`git diff 99b032e..HEAD`, rama `espanol`)
**Fuente**: commits 3da1436, 9efefb1, 7815244 + arreglos de auditoría en curso
**Enfoques aplicados**: 10/10, en forma breve, como pidió la orden ("solo hallazgos importantes"). Los aplicó el líder directamente sobre el diff ya leído, sin cargar las 10 skills por separado.
**Enfoques salteados**: ninguno

---

## Veredicto general: APROBAR CON CAMBIOS

El código es chico, sigue los patrones del repo y tiene tests en las partes puras. Hay dos riesgos de comportamiento real en Windows que ningún test cubre: el diálogo de la papelera puede abrirse detrás de otras ventanas (Bloom oculta la barra de tareas, así que no habría cómo encontrarlo), y el cuadro de notas no tiene nombre accesible. Se arreglan en el mismo ciclo.

## Veredicto por enfoque

| # | Enfoque | Veredicto | Críticos | Recomendaciones |
|---|---------|-----------|----------|-----------------|
| 1 | Diseño | Aprobar | 0 | 0 |
| 2 | UX | Aprobar con cambios | 0 | 1 |
| 3 | Frontend | Aprobar | 0 | 0 |
| 4 | Backend | Aprobar con cambios | 1 | 0 |
| 5 | Estructura | Aprobar | 0 | 0 |
| 6 | Mantenimiento del repo | Aprobar con cambios | 0 | 1 |
| 7 | Producción | Aprobar con cambios | 1 | 0 |
| 8 | Experiencia del desarrollador | Aprobar con cambios | 0 | 1 |
| 9 | Rendimiento | Aprobar | 0 | 0 |
| 10 | Accesibilidad | Aprobar con cambios | 0 | 1 |

## Problemas críticos (hay que arreglar)

| # | Problema | Enfoques | Archivo(s) | Impacto | Arreglo |
|---|----------|----------|------------|---------|---------|
| C1 | El diálogo de confirmación de la papelera se abre sin dueño (`SHEmptyRecycleBinW(None, …)`) desde un hilo nuevo. El Dock no se activa al hacer click, así que Windows puede abrir el diálogo **detrás** de las ventanas. Con la barra de tareas oculta por Bloom, no hay cómo traerlo al frente. | Backend, Producción | `src-tauri/src/dock_extras.rs` (`empty_recycle_bin`) | El usuario toca "Vaciar papelera", no ve nada, y queda un diálogo modal oculto. | Pasar el HWND de la ventana del Dock como dueño. Una ventana con dueño topmost aparece encima. El comando recibe `window: tauri::WebviewWindow`; el frontend no cambia. |
| C2 | "Importar ajustes" borra las notas si el archivo importado no las trae. | Producción, Backend | `src-tauri/src/commands.rs` (`import_settings`) | Se pierden notas al pasar la configuración entre PCs. | Conservar las claves de `is_reset_kept` cuando el import no las incluye (en curso). |

## Temas transversales

| Tema | Marcado por | Causa | Arreglo único |
|------|-------------|-------|---------------|
| Contenido del usuario guardado como si fuera un ajuste | Producción, Backend, UX | `bloom-notes-text` vive en `settings.json` junto a las preferencias, y todo lo que "limpia ajustes" lo arrastra | `is_reset_kept` como lista única de claves que se conservan, usada por reset **y** por import |

## Recomendaciones

| # | Recomendación | Enfoque | Archivo(s) | Arreglo |
|---|---------------|---------|------------|---------|
| R1 | El cuadro de notas solo tiene placeholder. Un lector de pantalla lo anuncia como "cuadro de edición" sin nombre. | Accesibilidad | `src/components/NotesPanel.tsx` | `aria-label={t("notch.notes.title")}` |
| R2 | "Vaciar papelera" aparece aunque la papelera esté vacía (sin efecto, sin aviso). | UX | `src/Dock.tsx` | Aceptable: Windows no muestra diálogo y no pasa nada. Se deja así y se anota. |
| R3 | La carpeta `tests/` es nueva y no está documentada en `AGENTS.md`. | Mantenimiento, DX | `AGENTS.md` | Una línea en Commands: `bun test tests/` y por qué van fuera de `src`. |
| R4 | `oxfmt --check` marca todos los archivos por CRLF. No es de esta fase, pero sirve saber que no es una puerta usable. | DX | — | Anotado, sin cambio. |

---

# Informes por enfoque

## 1. Diseño — Aprobar
Slider de desenfoque: usa `settings-slider`, `scale-display-value` y el ícono de lucide, igual que opacidad. Panel de notas: reusa `.qp`, `.qp-header` y `.qp-input`, con tamaño fijo 360×190 como los otros paneles. Los blur proporcionales (×1.25, ×2) mantienen la jerarquía visual que había entre menú, submenú y popup.

## 2. UX — Aprobar con cambios
Recorrido de la papelera: click derecho → ítem → diálogo de Windows → ícono actualizado. Riesgo C1 (diálogo oculto). R2: el ítem visible con la papelera vacía no confunde, porque no hace nada. Notas: el foco se toma al hacer click y la Island queda fija mientras se escribe. Hay que verificarlo a mano (PRUEBAS-PENDIENTES).

## 3. Frontend — Aprobar
`NotesPanel` guarda al soltar el foco y al desmontarse, porque el throttle descarta lo pendiente. Ignora el eco de sus propios guardados mientras tiene foco. Una clave borrada vacía el cuadro. Tipos: `NotchPanel`, `BloomMode` y `NotchPanelChoice` se extendieron en conjunto. `parseBlur` acota la entrada.

## 4. Backend — Aprobar con cambios
`empty_recycle_bin`: corre en un hilo STA propio, consulta antes si la papelera está vacía y distingue cancelación de error. Libera COM. Hallazgo C1 (sin ventana dueña). `is_reset_kept` está testeada.

## 5. Estructura — Aprobar
Hay módulos nuevos chicos y con una sola responsabilidad (`src/notes.ts`, `NotesPanel.tsx`). No aparecen dependencias nuevas ni dependencias circulares.

## 6. Mantenimiento del repo — Aprobar con cambios
Conventional commits: sí. i18n: claves en `en` y `es`, referencia regenerada. `SETTINGS.md`: actualizado. R3 (tests/ sin documentar).

## 7. Producción — Aprobar con cambios
Modos de falla: papelera bloqueada → error traducido. Usuario cancela → sin error. Reset → notas conservadas. Import → C2. Diálogo oculto → C1.

## 8. DX — Aprobar con cambios
Las puertas corren en local y en CI. R3 y R4.

## 9. Rendimiento — Aprobar
Notas: como mucho un guardado cada 500 ms mientras se escribe, que reescribe `settings.json` y emite un evento. Es despreciable para una persona. Papelera: una consulta sin caché solo al vaciar. Desenfoque: una variable CSS.

## 10. Accesibilidad — Aprobar con cambios
R1 (textarea sin nombre). El ítem de menú es un `<div onClick>` como el resto del menú del Dock: el problema ya existía antes y no es de esta fase.
