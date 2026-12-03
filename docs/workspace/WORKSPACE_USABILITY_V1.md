# GOV-17 — Sencillez operativa y continuidad del pensamiento

Principio incorporado por solicitud del mantenedor el 2 de diciembre de 2026: la mesa de trabajo no debe convertirse en un rompecabezas. Debe ser fácil navegar, consultar y escribir. Esta regla es transversal; los detalles de interacción y objetivos cuantitativos siguientes son propuestas verificables, pendientes de implementación y revisión.

## Regla normativa
La complejidad de la investigación filosófica no debe convertirse en complejidad de la interfaz. La libertad de organización es una capacidad opcional, nunca un requisito previo para trabajar. Priorizar comprensión, orientación, continuidad y recuperación sobre densidad funcional. Conservar funcionalidades existentes: ocultar controles secundarios detrás de accesos claros no significa eliminar herramientas ni datos. La sencillez no equivale a minimalismo visual: mantener cuatro apariencias, ornamentación y personalidad sin sacrificar legibilidad.

## Arquitectura de interacción
Una entrada a la mesa y una navegación estable. Tres intenciones primarias, no tres almacenes ni modos obligatorios: **Organizar**, **Consultar**, **Escribir**. El inicio permite continuar lo último, abrir un proyecto, abrir biblioteca/cuaderno y crear una página; ninguna configuración o plantilla obligatoria. Dentro del proyecto, mostrar nombre del contexto, árbol de páginas y ruta de retorno. Las herramientas especializadas (protocolo, conceptos, argumentación, Atlas, Tabloide, bitácora, exportación) aparecen agrupadas y disponibles según fase. No crear menús paralelos que lleven al mismo objeto sin distinguir su función.

El editor ocupa el espacio central; fuentes y notas se consultan en panel contextual colapsable, con enlace explícito al original. Insertar una referencia no exige abandonar el borrador ni volver a teclear sus datos. Al cerrar un panel, preservar selección, scroll, contexto y foco cuando corresponda. Modo concentración: ocultar paneles no esenciales con una acción reversible; mantener salida y estado de guardado visibles. En móvil, usar un panel activo, acceso claro al resto y retorno contextual; no copiar los tres paneles de escritorio. En tablet, respetar orientación y espacio de escritura. No exigir arrastrar, usar atajos, conocer comandos slash o entender términos técnicos para realizar una tarea.

## Reglas de diseño
- Cada vista tiene una intención principal reconocible y una acción primaria contextual. Acciones comunes visibles; opciones avanzadas mediante divulgación progresiva y etiquetas comprensibles. No esconder controles esenciales solo por alcanzar un número de botones.
- No forzar clasificar, etiquetar, relacionar o llenar campos metodológicos antes de escribir una idea; solo exigir información indispensable para seguridad o integridad académica, por ejemplo fuente/localizador si se presenta como cita verificable. Permitir guardar reflexión sin fuente.
- Consistencia de nombres, posición de acciones, iconos y estados en las cuatro apariencias. Un mismo objeto conserva identidad y un camino claro hacia su origen. Preferencias opcionales y restablecibles.
- Evitar modales apilados, navegación circular, pestañas redundantes, paneles que se solapan, avisos que interrumpen escritura y pérdida de foco por rerender. No usar menús anidados para operaciones frecuentes. Si se requiere confirmación de riesgo, no eliminarla para reducir clics.
- Búsqueda y filtros privados, acotados al ámbito autorizado; distinguir alcance y resultados incompletos si hay paginación. No indexar notas en buscador público. Mostrar estados vacíos con una acción útil; estados de carga, error y conflicto con recuperación comprensible.
- Eliminar fricción repetitiva con referencias a datos existentes, no duplicación. No medir avance intelectual por campos llenados. No añadir una pantalla nueva cuando una vista contextual resuelve la tarea sin perder comprensión; no forzar panel contextual si una vista completa es más accesible.

## Criterios verificables por fase
Objetivos de usabilidad propuestos, no métricas observadas. Contar acciones de navegación intencionales desde estado listo y sesión autorizada, excluyendo escritura de texto, espera de red, selección de un resultado concreto y confirmaciones de seguridad justificadas. Revisar con tareas de usuario y teclado/touch, no solo número de clics.

| ID | Tarea | Criterio de aceptación |
|---|---|---|
| U01 / 01 | Orientarse al entrar | Identificar proyecto/contexto y volver al inicio sin tutorial; acceso directo a último trabajo cuando exista. |
| U02 / 02–04 | Comenzar a escribir | Desde inicio de mesa, llegar a página libre editable en hasta 2 acciones de navegación, sin formulario metodológico obligatorio; tras guardado remoto, estado confirmado visible. |
| U03 / 05 | Consultar notas mientras escribe | Abrir panel de fuentes/notas en una acción desde el editor; seleccionar referencia autorizada y volver a escribir sin perder selección/borrador. |
| U04 / 05–06 | Abrir biblioteca/cuaderno del proyecto | Hasta 2 acciones desde inicio del proyecto; volver a contexto anterior sin buscar la ruta de nuevo. |
| U05 / 02–04 | Cambiar proyecto o página y regresar | Breadcrumb o retorno claro; manejar cambios pendientes sin pérdida, incluyendo fallo de red. |
| U06 / 01–13 | Encontrar función avanzada | Nombre comprensible y acceso visible desde grupo correspondiente; no depender de hover, atajo o comando oculto. |
| U07 / 01–13 | Leer/escribir en móvil y tablet | Sin desbordamiento horizontal accidental, controles tapados por teclado, modales apilados ni navegación obligatoria de tres paneles. |
| U08 / 03–11 | Concentrarse y salir | Ocultar paneles no esenciales y recuperarlos con una acción por transición, sin perder borrador ni estado de guardado. |
| U09 / 01–13 | Reconocer errores | Mensaje comprensible, acción siguiente y estado real; no obligar a reiniciar el flujo ni confundir guardado local/remoto. |
| U10 / 01–13 | Cambiar tema o usar teclado | Orden de acciones, nombres y foco coherentes; ornamentos no bloquean controles. |

Los objetivos U02–U04 se validan cuando la capacidad correspondiente exista; el shell 01 no promete edición persistente. Probar los recorridos en escritorio, tablet y móvil, con cuatro temas y ambos modos según matriz existente; usar datos sintéticos. Registrar pasos reales, bloqueos, tareas completadas sin ayuda y comentarios; revisión manual del mantenedor y, cuando sea viable, usuarios nuevos. Si una tarea común requiere instrucciones externas, tiene navegación circular o pierde trabajo, revisar el diseño antes de habilitarla. No sustituir accesibilidad, seguridad o integridad por puntuaciones de facilidad.

## Gobernanza
Cada nueva funcionalidad describe qué tarea resuelve, acceso principal, retorno, estado vacío/error, comportamiento móvil y qué componentes existentes reutiliza. Revisión rechaza duplicación de navegación sin razón, configuraciones obligatorias innecesarias y controles añadidos que no sirven a una tarea verificable. Las decisiones de diseño detalladas deben quedar en el catálogo y especificación de fase, sin abrir PR paralelo. GOV-17 se aplica desde 01A y no modifica el alcance de datos ni autoriza nuevas escrituras. No se han ejecutado pruebas ni iniciado implementación.

## Apertura sin fricción (GOV-18)
La consulta puede expandirse en flujo, panel derecho, modal o página completa según capacidad; no obligar a escoger modo en cada clic. Poder cambiar presentación y volver al trabajo sin perder contexto. El menú de modos es secundario; fallback por dispositivo no altera preferencia. Ver P01–P12 de [PRESENTATION_HOST](WORKSPACE_PRESENTATION_HOST_V1.md).
