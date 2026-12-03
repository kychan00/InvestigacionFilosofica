# Investigation UI Lab — 01A.5

Laboratorio local y sintético. Ejecutar desde la raíz del checkout de feature/research-workspace-v1:

    node scripts/qa/workspace-ui-lab/server.mjs

Abrir http://127.0.0.1:4179/ en el mismo equipo. Puerto alternativo mediante WORKSPACE_LAB_PORT. No usar una red pública ni introducir datos reales. El servidor escucha exclusivamente en loopback, valida Host, sirve rutas exactas permitidas, rechaza POST y no accede a Firebase, corpus, archivos de configuración ni credenciales. CSP limita recursos al propio servidor. El workflow existente copia casi todo el árbol: por eso el HTML se genera solo en la respuesta del servidor Node, no existe como página estática ni se modifica deploy.yml. El código fuente del laboratorio sí puede quedar visible en el repositorio público y en el staging por el rsync; no equivale a una página QA publicada. No hay navegación desde producción. No se ha desplegado.

## Recorridos

| Prueba | Procedimiento / evidencia esperada |
|---|---|
| Temas | Cambiar las cuatro apariencias y claro/oscuro; inspeccionar contraste y foco. El laboratorio usa fallbacks de tokens, no demuestra paridad con toda la CSS de perfil. |
| Ancho | Elegir 320,390,768,1024,1440 o disponible; se limita al ancho real. Verificar modo solicitado/efectivo, rotar tablet y usar split view. |
| Consulta | Escribir en borrador sintético, abrir en línea/derecha/modal/full y volver; cambiar modo desde selector interno. |
| Edición | Modificar nota de prueba, marcar bloqueo, intentar cambiar o cerrar; desmarcar y repetir. No prueba un editor rico real. |
| Error | Simular error de carga y consulta tardía; la última solicitud debe prevalecer. |
| Confirmación | Abrir confirmación, cancelar, Escape, confirmar; verificar foco, scroll y que no se ejecute ninguna eliminación real. |
| Primitivas | Buscar, validar campo, estados vacío/carga/error/offline y reintento; examinar teclado. |
| Ciclos | Botón 50 ciclos alterna modal/inline, verifica identidad/valor, cierre y bloqueo; es smoke síncrono, no medición de fugas de memoria ni suite completa. |

## Verificación específica
Comando sin instalar dependencias:

    node --test tests/workspace-*.test.mjs

Incluye los 34 casos previos y un caso de servidor local/allowlist. Prueba de navegador manual: registrar versión, ancho real, modo, tema, resultado, captura o error; cubrir 4×2×5 combinaciones cuando sea viable. Verificar Tab/Escape, foco de retorno, scroll, zoom, rotación, teclado virtual y VoiceOver en dispositivo real. No confundir ancho de contenedor con emulación completa del dispositivo. No declarar paso de C01–C08/P01–P12 hasta evidencia.

## Estado
Laboratorio y pruebas añadidos, ejecución pendiente. No cierre formal de 01A ni 00; no aprobación de shell, integración con perfil, persistencia o publicación. En 01 se compondrá shell con los mismos componentes, no se copiará el fixture.

## Validación 01A — corte c6ba621
Los registros de deterministic-preflight confirman los 35 casos de workspace aprobados en el commit anterior. Se añade smoke independiente de Chromium/WebKit; resultado pendiente. Ver [evidencia y límites](WORKSPACE_VALIDATION_01A_V1.md). No implica cierre de 01A ni despliegue.
