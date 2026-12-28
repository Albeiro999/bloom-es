# Pruebas pendientes (para Albeiro)

> **Histórico:** es la lista de la 3.10.2-plus. La 4.0 se probó de nuevo entera antes de publicarla.

Cosas que Claude no pudo comprobar a mano porque hacen falta tus ojos, tus cuentas o tu hardware. Cada una dice cómo probarla con `bun run tauri dev` (o con el instalador del Release final).

Marcá con `[x]` lo que funcione. Si algo falla, anotalo debajo y avisale a Claude.

## ✅ Ya comprobado por Claude en tu pantalla (2026-12-01, `bun run tauri dev`)

Probado activando cada función desde `settings.json` y mirando la pantalla. Tus ajustes se restauraron al final.

- **Íconos estilo Bloom:** cada app como insignia de flor con su símbolo (carpeta, globo, libreta, destellos, nota, chat). Inicio y Ajustes de Bloom intactos.
- **Íconos en blanco y negro:** todos grises.
- **Extras del Dock:** disco, Descargas y papelera llena a la derecha.
- **Carpetas en abanico:** click en Descargas → 20 archivos más nuevos en cuadrícula + "Abrir en el Explorador". Esc la cierra.
- **Papelera:** menú "Abrir / Vaciar papelera"; el diálogo de Windows aparece ADELANTE de todo; "No" no da error ni borra nada.
- **Island solo calendario:** sin temporizador por defecto (había quedado prendido por un arreglo de auditoría; corregido en `9cd030c`). Con el ajuste encendido, aparecen temporizador y Pomodoro.
- **Notas:** se escribe apenas hacés click y se guarda en `settings.json`.
- **Portapapeles:** registra lo copiado; click en un ítem lo pega en la app de atrás (probado en el Bloc de notas) y la Island se cierra.
- **Modo concentración:** el Dock desaparece, el borde inferior no lo revela, una ventana maximizada llega hasta abajo (sin hueco), y al apagarlo el Dock vuelve.
- **Grupos de apps:** abre las que existen y avisa una sola vez "No se pudo abrir: AppFalsa.exe". El mosaico muestra los íconos reales aunque las apps no estén fijadas.
- **Perfiles automáticos:** con el Bloc de notas al frente se aplicó el perfil en ≤15 s; al salir volvió a Normal en ~10 s.
- **Descargas:** muestra nombre, MB y velocidad, y al terminar "Descarga terminada" ~4 s.
- **Brillo de la Island:** rojo, acento de Windows (azul) y "fondo de pantalla" funcionan. Con Wallpaper Engine ahora toma el color del fondo que ves (lee su vista previa y salta el fundido negro): verificado, sale rojo con tu fondo de Sukuna.
- **Fondo animado:** la capa se dibuja (tinte del acento); el movimiento es lento y sutil, miralo vos.
- **Command Center y todo lo visto:** en español.

**Lo que sigue necesitándote a vos:** insignias con mensajes reales sin leer (WhatsApp/Discord), brillo con el ritmo de la música (con música sonando), % de copia al copiar una carpeta grande, y vaciar la papelera de verdad.

## Tarea 1 — Vaciar papelera
- [ ] Tirá un archivo a la papelera → click derecho en la papelera del Dock → "Vaciar papelera" → aparece el diálogo de Windows → Sí → el ícono pasa a vacío.
- [ ] Con la papelera ya vacía, "Vaciar papelera" no muestra ningún error.
- [ ] En el diálogo de Windows tocá "No": no aparece ningún error.
- (Si no ves la papelera en el Dock: Ajustes → Dock → Extras a la izquierda o derecha → Papelera.)

## Tarea 2 — Desenfoque del vidrio
- [ ] Ajustes → Apariencia → "Desenfoque del vidrio" a 0 → click derecho en el Dock: el fondo del menú se ve nítido.
- [ ] Lo mismo en 40: muy borroso. La vista previa de ventanas (pasar el mouse por un ícono abierto) también cambia.
- Ojo: las barras del Dock y de la Island **no** cambian. Su vidrio es solo transparencia (ver PLAN.md, Tarea 2, "Alcance real").


## Tarea 3 — Notas rápidas
- [ ] Ajustes → Island → "Notas rápidas" encendido → abrir la Island → pasar de panel (rueda o flechas) hasta "Notas".
- [ ] Hacé click en el cuadro y escribí: **las letras tienen que aparecer apenas hacés click** (la Island no toma foco sola; es lo más delicado).
- [ ] Mientras escribís, la Island no se cierra aunque saques el mouse. Click afuera → se cierra.
- [ ] Cerrá Bloom desde la bandeja y abrilo de nuevo: el texto sigue ahí.
- [ ] Ajustes → General → Restablecer: las notas **no** se borran.

## Cosas que no se pudieron correr
- [ ] **Escaneo de seguridad (`/claude-security`)**: necesita Python 3 y esta PC no lo tiene (`python` abre la Microsoft Store). No instalé nada. Si querés el escaneo, instalá Python 3 (python.org o `winget install Python.Python.3.12`) y pedile a Claude "/claude-security scan my branch". Mientras tanto, cada tarea pasó por `/code-review high`.
- [ ] (Tarea 1, después de la auditoría) El diálogo de "Vaciar papelera" aparece **delante** de todo, no escondido detrás de otras ventanas.

## Tarea 13 — Íconos en blanco y negro
- [ ] Ajustes → Dock → "Estilo de íconos" → "Blanco y negro": los íconos de apps, discos, carpetas y papelera se ven grises. El botón Inicio y los de Bloom mantienen su color.
- [ ] Pasá el mouse por un ícono: vuelve a color con una transición suave.
- [ ] Probalo con tema claro y oscuro. ¿Te gusta cómo se ve? Si querés que las apps abiertas mantengan su color, avisá (es un cambio chico).
- [ ] "Sistema" deja todo como antes.

## Tarea 4 — Pomodoro
- [ ] Abrí la Island en el panel calendario/temporizador → botón "Pomodoro" al lado de 5/15/25/50 → arranca 25:00 y arriba dice "Concentración · Ronda 1/4". Fijate que el botón entre bien en la fila.
- [ ] Al terminar suena el aviso, se carga "Descanso corto · Ronda 1/4" en 5:00 y queda en pausa → ▶ lo arranca.
- [ ] Tocar un preset (25 min) o reiniciar sale del modo Pomodoro.

## Tarea 6 — Carpetas en abanico
- [ ] Click en Descargas en el Dock → aparecen tus archivos más nuevos (abanico si son pocos, cuadrícula si son más de 8) → click en uno lo abre.
- [ ] "Abrir en el Explorador" al pie abre la carpeta. Ctrl+click en el ícono también.
- [ ] Se cierra con click afuera y con Esc (Esc puede no andar porque el Dock no toma teclado; avisá si no anda).
- [ ] Probá con una carpeta vacía (agregala en Ajustes → Dock → Extras) → "Esta carpeta está vacía".

## Tarea 5 — Modo concentración
- [ ] Island → Command Center → botón luna (click izquierdo): el Dock desaparece y **no queda hueco** abajo; las ventanas maximizadas ocupan toda la pantalla.
- [ ] Con el modo activo, poner música no hace asomar la Island. El temporizador/Pomodoro sí avisa al terminar.
- [ ] Llevar el mouse al borde inferior: el Dock NO aparece.
- [ ] Luna de nuevo: el Dock vuelve a su modo de antes (fijo/inteligente/asomar).
- [ ] Click derecho en la luna: abre la configuración de notificaciones de Windows.

## Tarea 7 — Grupos de apps
- [ ] Ajustes → Dock → Grupos de apps → nombre "Estudio" + elegir Word, navegador y Calculadora (tienen que estar fijadas) → Crear grupo.
- [ ] En el Dock aparece un ícono con un mosaico de 4 → click → abren las 3 apps.
- [ ] Click derecho en el grupo → "Quitar grupo" lo borra.

## Después de la auditoría de la Fase 2
- [ ] Pomodoro: al terminar una fase la Island muestra la campana de "terminado". Tocar el botón principal arranca la fase siguiente.
- [ ] Carpetas: mientras carga dice "Cargando…" y los archivos se pueden clickear (no pasan a la ventana de atrás).
- [ ] Grupos: si una app del grupo ya está abierta, la enfoca en vez de abrir otra ventana.
- [ ] Modo concentración: enchufar un USB no expande la Island. Con el Dock oculto, los clicks en el borde inferior llegan a la app de abajo.

## Tarea 8 — Historial del portapapeles
- [ ] Ajustes → Island → "Historial del portapapeles" encendido → copiá 3 textos de distintas apps → aparecen en el panel "Portapapeles" de la Island.
- [ ] Abrí el Bloc de notas, hacé click en un ítem → se pega ahí.
- [ ] Copiá una contraseña desde tu gestor de contraseñas (o el navegador) → **no** tiene que aparecer.
- [ ] Reiniciá Bloom con "Recordar al reiniciar" apagado → la lista arranca vacía.

## Tarea 9 — Fondo animado
- [ ] Ajustes → Apariencia → Fondo animado → "Aurora": el fondo del Dock y de la Island se mueve lento con tu color de acento. "Pulso": late suave. "Desactivado": quieto.

## Arreglos de la re-auditoría
- [ ] Abrir un grupo con una de sus apps ya en primer plano: no se minimiza.
- [ ] Una app fijada que pide administrador: si cancelás el UAC, no sale ningún error.

## Tarea 14
- [ ] De fábrica (ajuste apagado): abrí la Island en el calendario → se ve solo el calendario, más angosto, sin botones de temporizador, presets ni Pomodoro, y sin espacio vacío abajo.
- [ ] Ajustes → Island → "Temporizador y Pomodoro" aparece apagado. Al encenderlo, el calendario vuelve a tener el temporizador al lado y el "Sonido del temporizador" aparece debajo.
- [ ] Con el ajuste apagado, la hora de la pastilla compacta nunca se reemplaza por una cuenta regresiva.
- [ ] Encendé el ajuste, arrancá un temporizador y apagá el ajuste desde Ajustes → el temporizador se detiene, la pastilla vuelve a mostrar la hora y al reencender está en reposo.
- [ ] Con el ajuste encendido, dejá terminar un Pomodoro y tocá la pastilla compacta → abre la Island sin borrar el ciclo; el botón principal dice "Siguiente fase" y arranca la fase siguiente.
- [ ] Con el ajuste encendido, dejá terminar un temporizador común y tocá la pastilla → se borra el aviso de "terminado" (como antes); el botón dice "Reiniciar".
- [ ] Modo concentración encendido con un anuncio pendiente → la pastilla compacta no queda trabada y responde a clicks.

## Tarea 15
- [ ] Ajustes → Dock → "Estilo de íconos" → "Bloom": el Dock muestra cada app como una flor ondulada gris pizarra con un símbolo blanco (Chrome → globo, Discord → burbuja de chat, Spotify → nota, Code → </>, etc.). Una app desconocida lleva su inicial en blanco.
- [ ] El botón Inicio y el ícono de Ajustes de Bloom se ven igual que antes (no se convierten en flor).
- [ ] Un grupo de apps muestra el mosaico 2x2 con flores chicas; se distinguen los símbolos.
- [ ] Con carpetas, discos y papelera activados en el Dock: carpeta → carpeta, disco → disco duro, papelera → tacho. Con la papelera llena aparece un puntito rojo en la esquina; vacía, no.
- [ ] Con "Solo íconos" encendido, la flor ocupa el tamaño del ícono sin el recuadro redondeado de atrás. Probá también con el Dock en tema claro: el degradado se ve más claro y el símbolo sigue blanco.
- [ ] La vista previa de Ajustes → Dock cambia a flores al elegir "Bloom", incluidos los extras.
- [ ] Volvé a "Sistema" y "Blanco y negro": los íconos reales vuelven y el blanco y negro funciona como antes.
- [ ] Un ícono con imagen personalizada conserva su imagen en el estilo Bloom.

## Tarea 16
- [ ] De fábrica (Ajustes → Island → "Brillo de la Island" en "Carátula"): con música sonando y la Island abierta, el brillo detrás de la carátula se ve igual que antes.
- [ ] Elegí "Rojo", "Azul", etc.: con música, el brillo pasa a ser una luz suave de ese color (sin carátula) que se desvanece hacia los bordes. "Apagado": nunca hay brillo.
- [ ] "Acento de Windows": el color coincide con tu acento (Configuración de Windows → Personalización → Colores). Cambialo con la Island abierta y el brillo debería cambiar solo.
- [ ] "Fondo de pantalla": el brillo toma el color promedio de tu fondo. Cambiá el fondo de Windows y abrí la Island de nuevo: el color se actualiza. Con un fondo de color sólido usa ese color.
- [ ] "Brillo siempre visible" encendido con un color elegido: abrí la Island sin música (calendario) y se ve el brillo. Apagado: solo aparece con música.
- [ ] "Brillo siempre visible" con "Carátula": no aparece sin música (no hay carátula).
- [ ] "Brillo con el ritmo de la música" encendido: con música fuerte el brillo late (más intenso en los golpes, más tenue en los silencios) y se ve fluido. Pausá la música: el brillo queda estable.
- [ ] Con "Mostrar animaciones" desactivadas en Windows (Accesibilidad → Efectos visuales), el brillo no pulsa aunque el ajuste esté encendido.
- [ ] Ajustes → Island → "Brillo ambiental" apagado: no se ve ningún brillo, tampoco con "siempre visible".
- [ ] El selector y los dos interruptores aparecen en Ajustes → Island (sección Música) con los textos en español, y el cambio se aplica en la Island sin reiniciar.

## Tarea 10
- [ ] De fábrica: Ajustes → General → "Perfiles automáticos" está apagado y no cambia nada solo.
- [ ] Encendelo: aparece la lista (vacía), el campo de nombre y "Guardar actual como perfil".
- [ ] Dejá Bloom con el aspecto que querés para "Juegos" (por ejemplo otro tema y otras apps fijadas, como Calculadora), poné el nombre "Juegos" y tocá "Guardar actual como perfil": aparece en la lista. Después volvé a dejar Bloom como lo usás normalmente. Ojo: un ajuste que nunca tocaste no se guarda en el perfil y queda con el valor de "Normal"; cambiá a propósito lo que quieras que cambie.
- [ ] En "Juegos" tocá "Agregar regla de app", escribí notepad.exe y apretá Enter.
- [ ] Abrí el Bloc de notas y ponelo al frente: en 15 segundos o menos el Dock cambia a las apps fijadas de "Juegos" y los ajustes del perfil se aplican en el Dock y la Island sin reiniciar. En Ajustes aparece "Normal" en la lista y "Juegos" marcado como "Activo".
- [ ] Cerrá el Bloc de notas con la X (aunque el foco pase a Ajustes de Bloom) o pasá a otra ventana: a los ~10 segundos el Dock y los ajustes vuelven a como estaban antes (perfil "Normal").
- [ ] Alt+Tab rápido entre el Bloc de notas y otra app (menos de 10 s): no hay parpadeo, el perfil se mantiene.
- [ ] Regla de hora: agregá "Agregar regla de hora" a otro perfil con un rango que incluya la hora actual: en ≤ 15 s se aplica. Cambiá el rango para que no la incluya: vuelve a "Normal".
- [ ] Rango que cruza la medianoche (22:00 a 06:00): se aplica de noche y no de día.
- [ ] Dos perfiles con la misma regla de app o de hora: gana el primero de la lista, sin parpadeo entre ambos. Una regla de app le gana a una de hora.
- [ ] Apagá "Perfiles automáticos" con un perfil activo: Bloom vuelve una vez a "Normal" y después no cambia nada solo. Volvé a encenderlo y vuelve a evaluar.
- [ ] Eliminar un perfil lo saca de la lista; "Normal" no tiene botón de eliminar.
- [ ] Los textos de la sección están en español y los cambios de perfil no tocan tu idioma, tus notas rápidas ni tu historial del portapapeles.

## Tarea 11
- [ ] De fábrica (Ajustes → Dock → "Insignias de no leídos" apagado): nada cambia en el Dock aunque WhatsApp tenga mensajes sin leer.
- [ ] Encendé "Insignias de no leídos". Con WhatsApp de escritorio abierto, pedile a alguien (o a otro teléfono) que te mande un mensaje: en unos 3 segundos aparece una insignia roja con "1" arriba a la derecha del ícono. Leelo: la insignia desaparece.
- [ ] Con mensajes sin leer en WhatsApp de escritorio, anotá el título exacto de su ventana (PowerShell: `Get-Process | ? MainWindowTitle`). Si no muestra "(N)", avisá: la insignia solo va a funcionar con apps web (por ejemplo Gmail en el navegador).
- [ ] Mensajes de varios chats: el número sube (por ejemplo "3") y con más de 99 muestra "99+".
- [ ] Discord con mensajes o menciones sin leer: ¿aparece el número? (Discord a veces solo pone un punto en el título; si no hay número, no debe haber insignia. Anotá lo que pase.)
- [ ] Gmail abierto en el navegador con correos sin leer ("Recibidos (5) - ..."): el ícono del navegador muestra "5". Sin correos sin leer, sin insignia.
- [ ] Abrí un PDF o archivo con "(2024)" o "(2)" en el nombre (por ejemplo "Factura (2024).pdf" o "Copia (2).txt"): no aparece ninguna insignia.
- [ ] La insignia se ve bien con el estilo de íconos "Sistema", "Blanco y negro" y "Bloom" (queda roja y encima del ícono), y con "Solo íconos" encendido.
- [ ] Apagá el ajuste con la insignia visible: desaparece sin reiniciar.
- [ ] El interruptor aparece en Ajustes → Dock con los textos en español.

## Tarea 12

- [ ] Ajustes → Island → "Transferencias": el interruptor "Descargas y copias" aparece con textos en español y viene apagado de fábrica. Con él apagado, bajá un archivo grande: la Island no muestra nada.
- [ ] Encendelo (sin reiniciar) y bajá un archivo grande con Edge o Chrome: la Island colapsada muestra el nombre (cortado con "...") y, a la derecha, MB descargados y velocidad en MB/s, con una barra que se mueve debajo.
- [ ] Al terminar la descarga, la Island muestra una sola vez "Descarga terminada" con el nombre y después vuelve a la hora. Con el Dock/Island en modo Asomar o Inteligente, se asoma para el aviso.
- [ ] Con el Modo concentración activado, bajá un archivo: no aparece el aviso "Descarga terminada" (el progreso mientras baja sí puede verse).
- [ ] En una descarga de más de 1 minuto, los MB y la velocidad tienen que ir creciendo todo el tiempo (no quedarse en 0 ni congelados) y al terminar sale "Descarga terminada".
- [ ] Cancelá una descarga a medias: el progreso desaparece y NO aparece "Descarga terminada".
- [ ] Probá también con Firefox (archivo .part) y con dos descargas a la vez: se muestra una a la vez, sin errores.
- [ ] Copiá una carpeta grande a un pendrive: la Island muestra "Operación de archivos" con el porcentaje. Si no muestra el %, anotalo (UI Automation puede no exponer la barra en tu versión de Windows): debería verse igual "Operación de archivos" sin número.
- [ ] Al terminar la copia, el aviso de copia desaparece solo y no sale "Descarga terminada".
- [ ] Pasá el mouse por la Island mientras baja algo: vuelve a mostrar la hora y los widgets; al sacar el mouse, vuelve el progreso. Abrir un panel también lo oculta.
- [ ] Con el ajuste apagado y sin transferencias, Bloom no usa CPU extra (Administrador de tareas, pestaña Detalles, 0 % en reposo).
- [ ] Apagá el ajuste a mitad de una descarga: el progreso desaparece de la Island enseguida.
