# Fase 00C — Contratos de aceptación académica

Estado: especificación de casos, no resultados. Los módulos se habilitan por fase, no simular que existen. Datos de los ejemplos inventados o paráfrasis ilustrativas, no citas reales. Cada caso tendrá fixture sintético y evidencia reproducible. No introducir nueva epistemología contraria a ADR previos.

| ID / fase | Historia del investigador | Resultado esperado |
|---|---|---|
| A01 / 05 | Encuentra obra desde motor y guarda en proyecto existente | Biblioteca, asignación e identidad conservadas; referencia en página sin duplicar corpus |
| A02 / 05 | Inserta nota V1 en página y luego edita desde cuaderno | Vista actualizada, ID y relaciones intactos; texto canónico en nota original |
| A03 / 05 | Inserta cita académica desde nota y después modifica edición | Captura histórica conserva literal, edición y localizador; cambios explícitos, no automáticos |
| A04 / 05 | Retira lectura o borra nota referenciada | Cita capturada permanece; noteRef no disponible visible; escrito no se elimina |
| A05 / 06 | Clasifica obra como primaria en P1 y secundaria en P2 | Rol pertenece a asignación de proyecto, no registro bibliográfico global |
| A06 / 06 | Cambia estado por leer/en lectura/estudiada y registra avance | Estado y página actual opcionales; no inventar progreso porcentual sin total |
| A07 / 06 | Exporta bibliografía con metadatos incompletos | APA existente y futuros RIS/BibTeX/CSL preservan desconocidos; advertencias, no citas falsas |
| A08 / 07 | Inicia protocolo libre, modifica problema sin tesis | Campos opcionales y versiones; pregunta canónica del proyecto, sin duplicación |
| A09 / 08 | Distingue concepto, definición de autor y reflexión propia | Fuente/localizador e idioma cuando conocidos; interpretación claramente atribuida |
| A10 / 09 | Formula argumento, objeción y respuesta | Relaciones tipadas, conclusión opcional, no exigir tripleta ni linealidad |
| A11 / 10 | Acepta una afinidad sugerida y crea una conexión propia | Origen y estatus distintos; no inferir influencia histórica; Tabloide y Atlas existentes intactos |
| A12 / 11 | Escribe borrador con citas y genera referencias | Citas conservan trazabilidad y referencias deduplicadas por edición; no cambiar el texto propio |
| A13 / 11 | Exporta/importa proyecto a ámbito nuevo | Páginas, bloques, IDs remapeados, fuentes, notas, citas, enlaces, orden y posiciones restaurados; datos previos intactos |
| A14 / 12 | Registra cambio de perspectiva y tareas | Bitácora distingue evento técnico de reflexión propia; calendario opcional |
| A15 / transversal | Trabaja sin IA, sin red temporalmente o con conflicto | Herramientas esenciales operan sin IA; cambios pendientes visibles y recuperables según política |
| A16 / transversal | Utiliza dos cuentas, cambia de dispositivo/tema | Ninguna filtración en UI, red, logs o export; continuidad con cuatro temas |

## Flujo E2E de referencia
1. Crear proyecto sintético «Arte y sociedad» desde perfil anterior; guardar obra A desde motor simulado; anotar cita de texto ficticio en p. 12 y reflexión propia.
2. Abrir mesa, crear página «Problema», incorporar la nota mediante noteRef y la cita mediante citationRef. Modificar nota original y comprobar diferencias esperadas entre proyección viva y captura histórica.
3. Crear problema y concepto cuando sus fases estén activas; enlazar objeción y relación manual; verificar procedencia; desactivar IA y mantener contenido accesible.
4. Cambiar a otro tema/dispositivo, simular conflicto y resolver preservando borrador; retirar la obra sin borrar notas.
5. Exportar JSON/Markdown, importar a nuevo proyecto de prueba, comparar entidades y relaciones, y comprobar que un UID distinto no puede abrir los enlaces.
6. Archivar/restaurar y, en entorno aislado, purgar proyecto con verificación de ausencia de huérfanos. Confirmar que el corpus y el proyecto original de referencia no cambian.

## Criterios transversales
Aprobación por evidencia, no por cantidad de campos llenos. La investigación no requiere hipótesis ni metodología predefinida. Ningún dato de lectura o escritura sale a analítica/IA por defecto. Las exportaciones de citas requieren revisión académica cuando metadatos incompletos. Todo bloque futuro debe tener comportamiento de versión desconocida y exportación. Aceptación de UX por usuario no reemplaza pruebas de seguridad, accesibilidad y preservación. Las fases 01–04 usan datos simulados antes de activar persistencia.

## Usabilidad transversal
Además de A01–A16, ejecutar U01–U10 de [USABILITY](WORKSPACE_USABILITY_V1.md) según fase habilitada. Verificar recorrido sin tutorial obligatorio, consulta de fuentes sin perder borrador, accesos directos y retorno; registrar pasos, bloqueos y dispositivos. No considerar un recorrido aprobado únicamente porque sus componentes funcionan por separado.
