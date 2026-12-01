# Pruebas pendientes (para Albeiro)

Cosas que Claude no pudo comprobar a mano porque hacen falta tus ojos, tus cuentas o tu hardware. Cada una dice cómo probarla con `bun run tauri dev` (o con el instalador del Release final).

Marcá con `[x]` lo que funcione. Si algo falla, anotalo debajo y avisale a Claude.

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
