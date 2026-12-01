<div align="center">

<img src="https://github.com/user-attachments/assets/962887ec-636b-4e0f-90eb-0862c0feefca" width="72" />

# Bloom en español

**Un Notch y un Dock para Windows, ahora completamente en español.**

[![Descargar](https://img.shields.io/github/v/release/Albeiro999/bloom-es?label=Descargar%20instalador&style=for-the-badge&color=2ea043)](https://github.com/Albeiro999/bloom-es/releases/latest)
[![Compilación](https://img.shields.io/github/actions/workflow/status/Albeiro999/bloom-es/build-es.yml?branch=main&label=Compilaci%C3%B3n&style=for-the-badge)](https://github.com/Albeiro999/bloom-es/actions)
[![Licencia](https://img.shields.io/badge/licencia-GPL--3.0-blue?style=for-the-badge)](LICENSE)

<br/>

<img width="1920" alt="Bloom" src="https://github.com/user-attachments/assets/22041f25-a69e-457d-80d9-7dfbfbed2d29" />

</div>

---

## ¿Qué es esto?

**Bloom** reemplaza la barra de tareas de Windows por un **Dock** animado y agrega una **Isla (Notch)** arriba de la pantalla, al estilo Mac.

Esta es mi versión personalizada de [Bloom](https://github.com/little-systems/bloom), con:

- 🇪🇸 **Toda la interfaz en español**: ajustes, Dock, Notch, menús, avisos, bandeja del sistema y diálogos.
- 🐛 **Errores corregidos** (ver la lista más abajo).
- ⚙️ **Compilación automática**: cada cambio que subo genera un instalador nuevo en [Releases](https://github.com/Albeiro999/bloom-es/releases).

---

## ⬇️ Descargar e instalar

1. Andá a **[Releases → la última versión](https://github.com/Albeiro999/bloom-es/releases/latest)**.
2. En **Assets**, descargá uno de los dos:
   - **`bloom_3.10.2_x64-setup.exe`**: Bloom normal, con todos los efectos.
   - **`Bloom-Lite_3.10.2_x64-setup.exe`**: **Bloom Lite**, para PCs de pocos recursos (ver abajo).
3. Abrilo y seguí los pasos. Si ya tenés Bloom instalado, se instala encima y **tus ajustes se mantienen**.
4. Si Windows muestra **"Windows protegió tu PC"**, tocá **Más información → Ejecutar de todas formas**. Aparece porque el instalador no tiene firma digital.
5. Si algo sale en inglés: **Ajustes → General → Idioma → Español**.

Las actualizaciones automáticas están apagadas, porque bajarían la versión oficial en inglés. Las nuevas versiones se descargan desde Releases (en Bloom: **Ajustes → Acerca de → Descargar nuevas versiones**).

### 🪶 Bloom Lite (PCs de pocos recursos)

Es la misma app, pero viene con los efectos visuales apagados de fábrica: visualizador de audio, ambiente y glow de la portada, brillo de bordes y vistas previas de ventanas en el Dock. **No le falta ninguna función**: todo se puede volver a prender en Ajustes.

- Se instala como una app aparte ("Bloom Lite"), con sus propios ajustes.
- Instalá **una sola** de las dos versiones: las dos reemplazan la barra de tareas y no corren a la vez.

---

## ✨ Qué trae

### La Isla (Notch)

Una barra arriba de la pantalla que cambia según lo que estés haciendo. Deslizá o usá la rueda del mouse para cambiar de modo.

- **Música**: carátula, canción, controles y un visualizador que reacciona al sonido.
- **Centro de control**: Wi-Fi, Bluetooth, No molestar, volumen y brillo.
- **Estado**: batería y clima.
- **Calendario**: vista del mes con temporizador Pomodoro.
- **Dispositivos conectados**: audífonos, USB y batería de la PC.

### El Dock

<p align="center">
  <img width="576" alt="Dock de Bloom" src="https://github.com/user-attachments/assets/96229f0e-1246-4baf-b8ad-3e8f77142a12" />
</p>

Reemplaza la barra de tareas. Arrastrá para reordenar, pasá el mouse para ver las ventanas y hacé clic derecho para ver más opciones. Puede mostrar unidades, carpetas y la Papelera de reciclaje.

---

## 🛠️ Cambios respecto al original

**Traducción**
- Catálogo `es.json` completo: 677 mensajes.
- Textos que estaban fijos en inglés en el código ahora se pueden traducir: menú del botón Inicio, avisos de error, nombres de unidades y carpetas, modos de energía, dispositivos USB y diálogos de Exportar/Importar ajustes.

**Optimizaciones** (en las dos versiones)
- El visualizador de audio no procesa nada si está apagado, y cuando está prendido manda unas 30 actualizaciones por segundo (antes unas 90) y solo a la ventana que lo dibuja.
- Las miniaturas de ventanas solo se capturan si las vistas previas del Dock están prendidas. Antes se sacaba una captura cada vez que cambiabas de ventana.
- CPU, RAM, disco y red solo se consultan si tenés ese widget en el Notch. Antes se consultaban cada 3 segundos aunque no se mostraran.
- La barra de progreso de la música no se actualiza mientras está en pausa.
- Nuevo interruptor **Visualizador de audio** en Ajustes → Notch → Música.
- Sin conexiones al servidor del Bloom original: no se buscan actualizaciones ni anuncios de esa versión.

**Errores corregidos**
- Clima: el Notch no se enteraba al cambiar °C/°F o la ciudad desde Ajustes, y una temperatura de exactamente 0° se tomaba como error.
- Ajustes: el buscador de ciudad se reabría solo y podía mostrar resultados viejos.
- Notch: el aviso de actualización podía quedar trabado; se limpian bien los eventos de batería y de la pantalla de inicio.
- Dock: si fallaba guardar un ancla, el menú quedaba abierto y la lista quedaba desincronizada.
- Motor (Rust): un posible cierre inesperado al registrar la barra, re-registro de barras al cerrar, el visualizador leía mal el audio, una fuga de memoria del audio, un hilo que gastaba CPU al cerrar, y un recorte de rutas inseguro.

---

## 💻 Compilar vos mismo

Necesitás [Rust](https://rustup.rs/), [Bun](https://bun.sh/) y las herramientas de compilación de Visual Studio (C++).

```bash
git clone https://github.com/Albeiro999/bloom-es.git
cd bloom-es
bun install
bun run tauri dev      # probar
bun run tauri build    # crear instalador
```

O simplemente subí un cambio a `main`: GitHub Actions compila y publica el instalador en Releases solo.

---

## ❤️ Créditos

Bloom fue creado por **[sehaz](https://github.com/SehajveerSingh2005)** y el equipo de [little-systems](https://github.com/little-systems/bloom). Esta versión agrega la traducción al español, correcciones, optimizaciones y Bloom Lite. Si te gusta, apoyá al autor original: [Buy me a coffee ↗](https://buymeacoffee.com/sehaz).

Optimizado y mejorado en español por **[Albeiro999](https://github.com/Albeiro999/bloom-es)**.

Licencia: [GPL-3.0](LICENSE), la misma del proyecto original.
