# GOV-18 — Apertura flexible y estabilidad de las superficies

Solicitud del mantenedor, 2 de diciembre de 2026: permitir abrir contenidos dentro de la página, en panel derecho, en modal o en página completa, elegir la presentación cuando sea pertinente y evitar que estos cambios rompan la aplicación. Es una especificación de diseño, no una funcionalidad implementada ni una garantía de ausencia de errores.

## Principio
El contenido es independiente de su contenedor. La misma nota, ficha, concepto o página conserva su identidad, permisos, revisión, borrador y acciones al cambiar de presentación. No duplicar modelos, formularios, repositorios ni rutas por modo. La libertad de presentación complementa GOV-17: el acceso habitual debe funcionar con un clic, sin obligar a elegir un modo cada vez.

## Modos y política de apertura
| Modo | Nombre visible | Comportamiento |
|---|---|---|
| inline | Aquí mismo | Expansión en flujo del documento/lista, sin overlay; ideal para citas, definiciones breves y detalles. No modifica el contenido del bloque solo por abrirlo. |
| side | Panel derecho | Inspector no modal junto al contenido principal cuando hay espacio; permite seguir escribiendo y consultar simultáneamente. Ancho adaptable, cierre y ampliación visibles. |
| modal | Ventana emergente | Diálogo centrado para consulta breve o edición acotada; foco contenido, fondo inerte y cierre accesible. |
| full | Página completa | Superficie principal del workspace con breadcrumb y retorno; apta para lectura larga, edición intensiva, Atlas o Tabloide. No equivale a la Fullscreen API del navegador. |

Al hacer clic en un objeto se abre en el modo predeterminado según tipo, intención y espacio. Menú secundario «Abrir en…» accesible por botón, teclado y touch ofrece los modos compatibles; en vista abierta, controles para ampliar, cambiar de presentación y cerrar/volver. No exigir hover ni menú contextual del mouse. Selección recordada opcionalmente por clase de objeto y familia de dispositivo, nunca global para toda tarea; separar requestedMode de effectiveMode. Cambios automáticos responsive no sobrescriben preferencia. Preferencias solo visuales, no contenido, con reset y validación; persistencia después de aprobar contrato workspace/settings, mock hasta fase 04. Los modos no compatibles se omiten o explican; las confirmaciones de riesgo siguen siendo diálogos específicos, no pueden convertirse en inline para saltarse consentimiento.

| Contenido | Predeterminado propuesto | Alternativas pertinentes |
|---|---|---|
| Cita / definición breve | inline | side, modal, full si existe ficha completa |
| Nota / ficha bibliográfica / concepto | side si se consulta desde editor | inline resumen, modal, full |
| Página o borrador | full | side para consultar; inline solo resumen; modal si editor compatible y acotado |
| Argumento o relación | side | inline detalle, modal, full |
| Atlas / Tabloide | full | side solo vista ligera si se valida; no montar grafo pesado en modal pequeño |
| Confirmar eliminación / conflicto / operación crítica | modal controlado o vista dedicada | no convertir en presentación ordinaria |

La vista inline puede ser una proyección breve de lectura, no otro editor completo. Un contenido no tiene que soportar los cuatro modos si su naturaleza, dimensiones o accesibilidad no lo permiten. No anunciar alternativas como disponibles antes de implementar y probar.

## Contrato de componentes y estado
Añadir UI-11 PresentationHost (superficies inline/side/modal/full y lifecycle), UI-12 OpenModeMenu, y controlador de presentación de workspace. Usar Dialog, Panel, SplitPane, Drawer y StateView compartidos. El host neutral recibe nodos/capacidades y callbacks, no importa Firebase, editor, IA, identidad ni repositorios. El controlador de aplicación valida scope y permisos, resuelve contenido y navegación, usa un registro explícito por tipo. No crear cuatro implementaciones del formulario.

Contrato ilustrativo:
- requestOpen({entityRef, intent, requestedMode, anchorKey, returnContext}) -> resolved surface o error recuperable.
- changeMode(surfaceId, mode), requestClose(surfaceId, reason), returnToOrigin(), disposeScope().
- content adapter: supportedModes, readOnlyModes, create/update, snapshotView/restoreView, canSuspend, onResize, destroy. No aceptar HTML arbitrario; lifecycle idempotente.
- Estado de sesión: scopeGeneration, surfaceId, entityRef, requested/effectiveMode, viewRevision, transitionId, dirty/pending/conflict, returnContext y focusKey. Identidad y datos canónicos fuera del host; retorno/selección/scroll efímeros, no telemetría privada.

Una instancia editable por identidad de entidad/página en contexto activo, sin editores duplicados ni dos autosaves sobre el mismo borrador. Las vistas de lectura pueden compartir modelo/cache de sesión, no suscripciones separadas por contenedor. Reutilizar DOM/instancia cuando seguro; no mover un editor contenteditable activo entre padres durante IME, selección o drag. Si remount es inevitable, capturar estado, verificar que puede suspenderse, restaurar borrador, revisión, selección/scroll e historial compatible antes de destruir origen; si no es posible, aplazar cambio y ofrecer recuperación, nunca perder texto. No prometer historial intacto si el spike no lo demuestra: bloquear transición destructiva. No recrear página completa por abrir panel o cambiar tema.

## Transiciones y navegación
- Resolver/validar siguiente modo y tamaño antes de alterar vista actual. Preparar host destino, conservar estado, confirmar transición y limpiar recursos anteriores; si falla mount/render/import, volver a vista válida, conservar borrador y mostrar retry. No ejecutar escrituras solo por abrir/cambiar modo.
- Una transición vigente por superficie; invalidar callbacks tardíos con transitionId y scopeGeneration. Cambio rápido A→B→C: C prevalece si es válido, no reabrir A tras respuesta tardía. Durante IME/drag/guardado pendiente, mantener estado y aplicar transición segura o pedir decisión explícita; no bloquear toda página por una consulta.
- Máximo inicial: una página principal, un inspector derecho, un overlay modal activo y expansiones inline ligeras acotadas. Inspector nuevo reemplaza al anterior tras comprobar borrador, no agrega columnas. No modales apilados; confirmación dentro de diálogo actual o flujo serializado. Navegación móvil y overlay comparten coordinación para no superponerse.
- Full cambia ruta privada con history; inline, side y modal son estado contextual sin entradas de history por cada toggle. Volver desde full restaura origen, scroll/foco y contexto si siguen autorizados. Atrás/cerrar primero resuelve borrador y overlay según contrato de navegación, sin atrapar historial ni recargar. Deep links solo después del gate de privacidad; fallback a ruta válida cuando origen ya no existe.
- Cierre de superficie no equivale a borrar ni descartar. Si hay cambios no confirmados: guardar/reintentar, conservar según política, exportar o descartar explícitamente. Cambio de UID/scope revoca vistas privadas inmediatamente, cancela listeners y limpia memoria; no restaurar contenido de otra cuenta.

## Responsive y protección de layout
| Entorno | Panel derecho | Modal | Full / inline |
|---|---|---|---|
| Escritorio | SplitPane adaptable; mínimo propuesto editor 480 px e inspector 320 px cuando coexisten, descontando sidebar/gaps. Colapsar navegación o usar fallback si no cabe. | Diálogo con ancho/alto acotados, scroll interno y fondo inerte. | Full dentro del shell; inline en flujo. |
| Tablet | Split en horizontal si mínimos y teclado lo permiten; vertical preferir sheet/página completa contextual. | Diálogo o sheet adaptable con controles accesibles. | Full/inline sin pérdida de posición. |
| Móvil | Sheet de altura adaptable o página completa de consulta con retorno al borrador, no columna estrecha. Identificar modo efectivo; conservar preferencia side para pantalla amplia. | Sheet o diálogo de pantalla adaptable, una capa activa. | Full con retorno visible; inline sin overflow. |

Usar grid/flex con min-width:0, min-height:0, minmax(0,1fr), max-inline-size, overflow controlado, dvh con fallback, safe areas y respuesta a viewport/teclado virtual. No anchos fijos que empujen la página, no transformaciones que rompan posición de overlays, no scroll horizontal global ni doble scroll accidental. Scroll del documento preservado; bloquear fondo solo para modal, restaurar bloqueo al cerrar o fallar. Host modal en top layer si dialog nativo supera pruebas; un solo coordinador de overlays/foco y z-index semántico para fallback. Si se monta fuera de raíz de tema, heredar/aplicar tokens y limpiar sin duplicar tema. ResizeObserver y listeners acotados, desconexión al destroy; redimensionar visualizaciones una vez estable, no loops de layout. No bloquear zoom/pinch global. Drag de panel con alternativa de teclado/botones; guardar ancho solo si permitido y clamp al viewport.

Panel no modal no atrapa foco ni vuelve inerte el editor. Inline usa botón con aria-expanded/controls y mantiene foco al colapsar. Modal usa nombre accesible, Escape cuando seguro, foco inicial y retorno; si disparador desapareció, fallback al encabezado contextual. Full enfoca título o control pertinente, conserva retorno; respetar movimiento reducido. No usar solo color para indicar modo o estado. Abrir consulta no roba foco de escritura salvo acción explícita y necesidad de accesibilidad.

## Fallos, aislamiento y presupuesto
Carga lazy de contenido pesado únicamente al abrir. Fallo de una ficha/Atlas/inspector queda aislado en su superficie con StateView y retry; no dejar pantalla blanca, overlay bloqueante ni destruir shell. Capturar promesas rechazadas y fallos de transición en límite de aplicación, sin logs de texto o referencias privadas. Reusar suscripciones y modelos existentes, sin escrituras ni descargas repetidas por cambiar modo. Limitar expansiones inline costosas y no cargar grafos fuera de vista. Medir baseline antes/después y comparar consumo de listeners, DOM, memoria y layout con la matriz de presupuesto existente. No usar métricas ficticias de estabilidad.

## Casos de aceptación P01–P12 (pendientes)
| ID | Escenario | Resultado requerido |
|---|---|---|
| P01 | Abrir misma nota inline→side→modal→full→retorno | Mismo ID y revisión; no copias, escrituras por transición ni cambios de fuente. |
| P02 | Consultar una cita desde editor, cambiar presentación | Borrador y contexto intactos, retorno a selección/scroll cuando corresponda. |
| P03 | Cambio de modo con edición sin confirmar, IME, undo/redo y guardado en curso | No pérdida, duplicación ni reset silencioso; transición segura o bloqueo explicable. |
| P04 | Abrir/cerrar y alternar repetidamente (objetivo 50 ciclos en smoke) | Sin listeners/observers/timers huérfanos, nodos duplicados ni crecimiento sostenido atribuible; medir tras cleanup. |
| P05 | 320/390/768/1024/1440 px y rotación con panel abierto | Sin overflow global, solapamiento ni controles inaccesibles; fallback reversible. |
| P06 | Teclado virtual iOS/iPad, zoom y scroll | Campo y controles alcanzables, scroll restaurado, pinch permitido. |
| P07 | Escape, Tab, cierre, atrás, trigger removido | Foco y navegación coherentes, fondo modal desbloqueado, ningún trap fuera del modal. |
| P08 | Cambio rápido de entidad/modo, respuesta tardía o desconexión | Solo estado vigente, error local recuperable, no pantalla blanca. |
| P09 | Cerrar sesión/cambiar usuario con superficie abierta | Limpiar contexto y callbacks; no fuga de notas ni reapertura de UID anterior. |
| P10 | Cuatro temas × claro/oscuro, cambio de tema con contenido abierto | Misma interacción, tokens correctos también en overlays, no remount innecesario. |
| P11 | Abrir confirmación con inspector/modal activo, Atlas pesado o modo no compatible | Sin overlays apilados, política de capacidades y fallback respetados. |
| P12 | Fallo inyectado en render/import/transition, flag apagado | Mantener o recuperar vista válida y borrador, liberar foco/scroll, funciones legacy intactas. |

Fases: 01A primitives/host y galería sintética; 01 integración shell de solo lectura, cuatro modos con mock y fallback responsive; 02 páginas y retorno; 03 spike de editor y transiciones; 04 confirmación de persistencia, recuperación y preferencias; 05+ adaptadores de entidades reales con pruebas de paridad. P01–P12 se ejecutan por capacidad, no se promete edición real en 01. Safari/iPad real cuando disponible, declarar limitación del emulador. Gate de liberación: cero fallos críticos observados en escenarios ejecutados, sin pérdida de datos, sin regresión del perfil/motor/Atlas. No iniciar código ni pruebas funcionales en fase 00; revisar con mantenedor antes de 01A.
