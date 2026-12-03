# Fase 00C — Contrato del editor de bloques

Estado: propuesta para revisión, no implementación. Complementa PHYSICAL_STORAGE y SAVE_AND_BUDGET. Objetivo: escribir con continuidad similar a Notion, sin confundir el documento editable con las entidades académicas existentes.

## Arquitectura y decisión a validar
Preferir una sola instancia de Tiptap/ProseMirror por página activa frente a un editor independiente por bloque (selección continua, teclado, clipboard e historial coherentes). Cada nodo superior porta un blockId estable y el adaptador transforma la página a registros wsBlocks. No guardar el JSON monolítico del editor en Firestore. El dominio canónico es propio, versionado, sin dependencia de un servicio comercial; el editor es una proyección. Tiptap Core es candidato MIT y framework-agnostic; extensiones Pro, colaboración y servicios cloud quedan excluidos. Referencias: https://tiptap.dev/docs/editor/getting-started/overview ; https://tiptap.dev/docs/editor/getting-started/install/vanilla-javascript ; https://tiptap.dev/docs/editor/core-concepts/schema .

Comparación para spike: Tiptap/ProseMirror (selección y extensiones, mayor complejidad de adaptador); ProseMirror directo (control, más trabajo de integración); textarea con acciones simples (fallback accesible y portable, no experiencia enriquecida equivalente). No elegir por popularidad. Gate 03: licencia de cada dependencia fijada, bundle, round-trip sin pérdida, teclado, IME, Safari/iPad, clipboard seguro y pruebas de IDs. Si falla un criterio crítico, no aprobar ADR 004 hasta evaluar alternativa. Sin instalar dependencias en 00.

## Catálogo inicial de nodos
| Tipo | Payload canónico | Comportamiento |
|---|---|---|
| paragraph | content: segmentos de texto/marcas; semanticRole opcional | Texto libre, reflexión o hipótesis explícita |
| heading | level 1..3, content | Índice derivado, no duplicar título de página |
| list | kind bullet/ordered, items estructurados | Anidación interna acotada, no subcolecciones |
| quoteText | content, attribution opcional | Cita informal, no presentar como cita académica verificada |
| divider | objeto vacío | Separación visual |
| todo | content, checked boolean | Tarea local; entidad Task futura mediante referencia, no sincronización implícita |
| pageRef | EntityRef de mismo ámbito | Navegación, fallback no disponible |
| workRef | EntityRef biblioteca/asignación | Vista de fuente existente |
| noteRef | EntityRef note | Abrir cuaderno original, sin duplicar nota |
| citationRef | captura literal, fuente, edición, locator, optional noteRef/revision | Evidencia histórica, explícitamente versionada |

Marcas: bold, italic, underline, strike, code, link (http/https), sub/superscript si spike lo admite. Texto Unicode y saltos preservados; límites UTF-8; no HTML arbitrario, scripts, embeds remotos, estilos libres o URLs ejecutables. Imágenes, tablas complejas, fórmulas y bloques académicos extendidos en fases posteriores. Un tipo desconocido se presenta como bloque opaco de solo lectura con opción exportar; nunca se elimina ni convierte automáticamente.

## Ciclo de edición
- Abrir página: recuperar página y TODOS sus bloques activos, paginando consultas hasta el límite. Mientras carga, mostrar estado y no editar. Nunca inicializar editor editable con una proyección incompleta ni interpretar bloques aún no cargados como eliminados.
- Crear bloque: ID opaco único, orden rank; Enter al dividir conserva ID original en primera parte, asigna ID nuevo a segunda. Unir conserva ID del bloque destino; el otro queda trashed. Duplicar asigna IDs nuevos y conserva refs originales. Pegar contenido interno también crea IDs nuevos, salvo acción explícita de movimiento. Arrastrar dentro de página cambia rank, no ID.
- Convertir tipo preserva ID si transformación es reversible o confirmada; impedir conversión que destruya evidencia/atribución sin advertencia. Referencias académicas se tratan como nodos atómicos, con edición mediante el módulo de origen. No tratar quoteText como citationRef sin selección de fuente/localizador.
- El adaptador calcula cambios por ID, no por posición: create/update/trash/move. Guarda texto por bloque y cambios estructurales compuestos por una sola transacción acotada. Split/merge/reordenamiento verifica structureRevision y revisiones afectadas; no publicar mitad de operación.
- Reconciliar snapshot remoto: mantener selección y scroll; aplicar cambios no conflictivos sin reconstruir editor completo. Si toca bloque sucio, conservar borrador y mostrar comparación. No introducir cambios remotos en historial undo local.
- Undo/redo local representa intención de edición; si un cambio ya confirmado se deshace, producir operación nueva con CAS. No confundir undo con historial de revisiones. Deshacer borrado permanente no se promete.
- Pegar HTML se convierte a esquema permitido, eliminando scripts, event handlers, iframes y protocolos inseguros. Texto no representable se conserva como texto cuando posible; notificar conversiones. No enviar clipboard a red.
- IME/composición: no reemplazar DOM, confirmar autosave después de composición o checkpoint seguro. Drag tiene alternativa por menú y teclado.

## Operaciones y aceptación
| Acción | Resultado verificable |
|---|---|
| Escribir, recargar tras ack | Mismo contenido, IDs y orden |
| Abrir página de 150 bloques | Carga paginada completa antes de editar |
| Enter, Backspace, duplicar, pegar | Identidad estable; sin pérdida de contenido ni doble ID |
| Reordenar simultáneamente | CAS detecta conflicto, no sobrescritura |
| Insertar cita desde cuaderno | Conserva fuente/edición/locator, nota original intacta |
| Abrir versión futura de bloque | Fallback sin alteración, exportación conserva payload |
| Safari/iPad con teclado táctil | Selección, acentos, pegado, scroll y menú utilizables |
| Error red durante split/merge | Todo o nada remoto; borrador local recuperable |

Pruebas con fixtures sintéticos. Limitar una operación estructural a un segmento pequeño según presupuesto real de reglas y transacción; si excede, rechazar con alternativa explícita, no fragmentar una mutación inseparable. Antes de aceptar ADR 004, reportar resultados medidos; esta especificación no certifica funcionamiento.

## Integración con PresentationHost
GOV-18: una instancia editable por identidad de página activa. Cambiar modo de una superficie de consulta no debe reconstruir editor. No reparentar contenteditable durante IME/drag; snapshot/restore y remount solo tras spike sin pérdida de texto, selección ni historial necesario. Bloquear o aplazar transición si no se puede preservar estado; mantener borrador y opciones de recuperación. Ver P02/P03/P06 en [PRESENTATION_HOST](WORKSPACE_PRESENTATION_HOST_V1.md).


## Implementación 03A
Ver [WORKSPACE_BLOCK_MODEL_V1.md](WORKSPACE_BLOCK_MODEL_V1.md). Dominio y proyección de solo lectura local añadidos, sin dependencia de editor; ADR 004 y gate 03 siguen pendientes. Pruebas nuevas diferidas, no certificar continuidad del editor ni persistencia.

## 03B — primer corte provisional
Ver [WORKSPACE_EDITOR_SPIKE_V1.md](WORKSPACE_EDITOR_SPIKE_V1.md). Adaptador nativo inicial, sin aprobación de ADR ni cierre de G3.
