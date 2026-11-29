# Constelaciones de pensamiento — cuaderno privado V1

PR único: feature/private-research-notebook. Fase 01: contrato y persistencia; aún sin UI.

## Alcance y fases
1. Modelo y persistencia privada (esta fase).
2. Modal de anotaciones por lectura, gestión de borradores y ciclo de sesión.
3. APA 7: fuente, edición consultada, locadores, cita literal/paráfrasis, bibliografía y copiado.
4. Archivo de notas por proyecto y colección.
5. Tabloide 2D con posiciones, zoom, pan, acceso por teclado y alternativa de lista.
6. Atlas privado: vínculos explícitos y afinidades locales, distinguibles; sin enviar texto fuera.
7. Temas existentes, claro/oscuro, móvil y escritorio.
8. Exportación privada iniciada por el propietario.
9. Auditoría integral y revisión antes de fusionar.

## Modelo
users/{uid}/projects/{projectId}/notes/{noteId}: documento independiente de la lectura, con schemaVersion, source (referencia bibliográfica capturada de la obra guardada), type, title, body literal, locator, edition, tags, pinned, includeInAtlas, createdAt/updatedAt. El ID de lectura se conserva incluso al retirarla del proyecto. No se reescribe la fuente en una edición ordinaria. Los campos desconocidos permanecen vacíos; las páginas de la publicación y el localizador de cita son distintos. No se adivinan DOI, edición ni año. Una cita literal requiere localizador; se preservan saltos de línea y espacios. Límites validan sin truncar el cuerpo.

Se reservan noteLinks y noteBoards como colecciones hermanas para fases posteriores. La eliminación de proyecto las limpia; quitar una lectura no borra notas. Antes de activar enlaces/posiciones, implementar su limpieza al borrar una nota y verificar la eliminación concurrente de proyectos. En la UI, confirmar explícitamente el borrado irreversible del proyecto con sus notas; considerar exportación previa.

## Privacidad
Se reutilizan reglas Firestore de propietario autenticado y correo verificado (no se modifican en esta fase). El adaptador comprueba además la sesión, valida segmentos de ruta y usa transacciones para comprobar que existen proyecto y lectura al crear, y proyecto y nota al editar/eliminar. Los datos no se añaden al catálogo público, analítica, almacenamiento local propio ni servicios de IA. No son cifrado de extremo a extremo: Firebase es el proveedor de almacenamiento. No hay sincronización a otros proyectos. El futuro controlador debe cancelar listeners y limpiar vistas/borradores al cambiar de proyecto o cuenta y manejar errores sin afirmar guardado antes de confirmación. Pruebas de modelo y reglas estáticas no sustituyen las pruebas con Firebase Emulator y dos cuentas (pendientes antes de liberar UI). No se despliega nada en producción en esta fase.

## Fase 02
Modal nativo por lectura, seis tipos, localizador y edición consultada, filtro por tipo, contador, contenido literal mediante textContent, borrador en memoria protegido al cerrar, confirmación de guardado, cancelación de listeners y limpieza al cambiar de proyecto/cuenta. CSS independiente y responsive. APA, archivo global, Atlas y prueba real de aislamiento siguen pendientes. No persistir borradores fuera de Firebase. No se promete recuperación de borrador tras recarga o cierre de sesión.

## Fase 03
Motor APA 7 en español: citas cortas/en bloque, autoría múltiple, corporativa, fecha y localizador, edición y traducción, referencias de artículo/libro/tesis. Los apellidos no se infieren de nombres completos: confirmar forma APA (Apellido, I.; ...; =Entidad). El usuario puede corregir datos por nota; no se altera corpus. Copia enriquecida HTML y texto de respaldo, sin envío externo. Las reflexiones no se atribuyen automáticamente: copiar como paráfrasis requiere confirmación. Casos especializados (capítulos, obras clásicas con fechas a. C., desambiguación a/b) requieren revisión manual. Referencias: https://owl.purdue.edu/owl/research_and_citation/apa_style/apa_formatting_and_style_guide/reference_list_textual_sources.html ; https://owl.purdue.edu/owl/research_and_citation/apa_style/apa_formatting_and_style_guide/reference_list_author_authors.html .

## Fase 04
Archivo de notas por proyecto: búsqueda local por contenido, título, fuente, autor, página y etiquetas; filtros por tipo, lectura, colección, destacadas y lecturas retiradas. Agrupa por ID estable de obra, muestra fuente y permite abrir/editar una anotación existente aunque su lectura se haya retirado. No crea notas de fuentes retiradas hasta volver a asignarlas. Reutiliza la única suscripción del proyecto y limpia el archivo al cambiar de contexto. Las colecciones siguen la asignación actual de la lectura, no una copia histórica. Tabloide y Atlas pendientes.

## Fase 05
Tabloide 2D con tarjetas DOM de tamaño fijo, procedencia visible y apertura al modal. Zoom, encuadre, desplazamiento, arrastre de asas y movimiento por flechas. Layout por fuente determinista, posiciones por nota en noteBoards/{noteId}, sin duplicar texto. Las posiciones se escriben al terminar un arrastre (o movimiento de teclado), transacción verifica proyecto y nota; falla restaura la última posición confirmada. Eliminar una nota limpia su posición. Las vistas comparten filtros y la lista sigue disponible. No se persiste el zoom ni se incorporan aún relaciones semánticas. Pruebas de gestos y emulador pendientes.

## Fase 06
Atlas privado complementario: grafo SVG con fuentes y notas incluidas, relaciones manuales (afinidad, contradicción, fundamentación, influencia, interrogación, comparación), justificación opcional, y sugerencias locales TF-IDF/coseno con términos compartidos. No se infiere relación histórica. Máximo 90 notas visibles por colección; máximo 2 afinidades por nota y 30 relaciones manuales por nota. Una relación manual por par, con dirección explícita en el listado. Las coordenadas del Tabloide no se modifican. Las relaciones manuales se muestran también en el tablero; solo entre notas visibles e incluidas. Firestore verifica ambos extremos y mantiene índices de vínculos en los documentos de nota; eliminación de nota retira relaciones y coordenadas en una transacción. La exclusión del Atlas oculta las conexiones sin borrarlas. Se conserva el Atlas bibliográfico existente. Las pruebas con dos cuentas y gestos reales siguen pendientes.

## Fase 07
Tokens visuales privados para Predeterminado, Territorio, Marginalia y Observatorio, claro/oscuro. Distinción de tipos de nota mediante color y texto, patrones de cuadrícula/cartografía/papel/carta celeste, foco visible, movimiento reducido y navegación móvil 2x2. Editor antes del archivo en pantallas estrechas, sin alterar datos ni posiciones. Smoke de navegador con Firebase simulado, 32 combinaciones (320/390/768/1440 x cuatro estilos x dos modos) y capturas representativas; pendiente ejecución. La prueba no valida reglas reales de Firebase. La eliminación del último proyecto limpia también el estado del cuaderno.

## Fase 08
Exportación iniciada explícitamente por el propietario desde el cuaderno. Alcance: proyecto completo (incluye notas de lecturas retiradas), o vista filtrada (colección, texto, lectura, tipo y destacadas). Usa la instantánea cargada, no borradores sin guardar. Revalida UID y correo verificado en el clic; bloquea si carga/error o selección vacía. Genera Blob local sin peticiones ni cambios a Firestore. Markdown conserva los cuerpos en bloques literales; XLSX OOXML real con celdas inlineStr, sin fórmulas, filtros y encabezado fijo; TXT incluye citas textuales listas, referencias deduplicadas y advertencias, sin atribuir reflexiones automáticamente. El formato plano no conserva cursivas APA y requiere revisión académica. No exporta aún coordenadas ni relaciones del Atlas (no es una copia de seguridad restaurable). El archivo descargado deja de estar protegido por Firebase. No se exportan UID, correo ni información de otros proyectos. Pruebas con datos simulados y revisión real pendientes.

## Fase 09A — aislamiento y ciclo de vida
Workflow aislado de Firestore Emulator con proyecto demo, sin credenciales de producción. Pruebas de lectura/listado/escritura para propietario verificado, otra cuenta, cuenta sin verificar y visitante, y transacciones del repositorio real (sustitución de imports CDN/configuración para Node). Marcador deleting antes del barrido; las transacciones del cuaderno rechazan escrituras en proyectos marcados. UI limpia el cuaderno y permite reintento de borrado; callbacks de otra selección se descartan. Las reglas existentes se conservan: el marcador protege clientes cooperantes, no constituye una restricción de integridad para escritura directa del propietario; otras operaciones de biblioteca quedan fuera de esta auditoría. CI pendiente. Fase 09B: gestos, lectura independiente XLSX y regresiones.

## Fase 09B — gestos y portabilidad
Smoke Chromium: descarga MD/XLSX/TXT, arrastre con ratón, flechas, foco preservado durante guardado, restauración al fallar una escritura, pan y pinch por eventos táctiles CDP y coordenadas tras recargar. El almacenamiento de la prueba de navegador es simulado; el workflow Firestore Emulator verifica las transacciones reales por separado. El asa usa aria-disabled mientras una escritura está pendiente y mantiene el foco; los handlers rechazan operaciones concurrentes. Un lector independiente openpyxl 3.1.5 verifica el XLSX generado por el motor real, CRC, 26 columnas, valores literales, ausencia de fórmulas, filtro y encabezado fijo. No equivale a una prueba física en Safari/iOS ni Microsoft Excel; falta ejecución CI de este commit y validación de producción posterior a merge.

## Mejora posterior a V1: ficha bibliográfica privada reutilizable
Los metadatos disponibles se precargan desde la obra guardada; la autoría APA se deriva solo de nombres invertidos explícitos, no de apellidos supuestos. Las correcciones se almacenan en users/{uid}/workBibliographies/{workId}, suscripción privada por cuenta, y se reutilizan en todos los proyectos. Las notas antiguas mantienen su edición y bibliografía históricas. La biblioteca permite editar la ficha; el alta manual permite completar los campos y guardarlos. Las fichas se conservan si se quita una obra de biblioteca para no perder datos de proyectos existentes; no son públicas. No se consulta DOI ni se inventa edición, traducción, volumen o páginas ausentes. Registros antiguos incompletos pueden requerir edición manual. CI pendiente.

Pruebas adicionales: precarga de ficha guardada frente a edición histórica en Chromium, aislamiento de workBibliographies y preservación al eliminar proyecto en emulador. Si falla la lectura de fichas, se permite anotar con metadatos de la obra y se bloquea reemplazar la ficha hasta recuperar la suscripción.

## Rediseño editorial de modales
Cabeceras con frontispicios SVG locales por tema (monograma, rosa cartográfica, libro y carta celeste), jerarquía editorial, separación de archivo y escritura, controles y tarjetas de cita refinados, acordeones de metadatos, ficha bibliográfica con los mismos tokens que el cuaderno. En móvil se prioriza escritura, se oculta el ornamento y se conserva un único flujo de scroll. No cambian modelo, reglas ni persistencia. Smoke de geometría y tema en los dos modales: 64 combinaciones, con capturas. Pendiente CI.

### Variante barroca de los modales
Se añaden marcos dobles de encuadernación, frisos simétricos de volutas, esquinas de acanto grabadas, medallones ornamentales con cuatro motivos, cartelas de sección, comillas decorativas y sellos. Paletas existentes; dorado de tinta en Marginalia, contraste claro/oscuro, miniatura del medallón a partir de 390 px, sin ornamento encima de campos ni recursos externos. SVG originales e inertes. Smoke ampliado a comprobar ornamentos, controles de cierre de 44 px, geometría de acordeones abiertos y capturas de escritorio y móvil; no se alteran datos, reglas ni flujos. Pendiente CI de la variante.

### Tablet: códice adaptativo
En 701–1366 px se reserva el ancho útil para la escritura, en vertical (o ventana estrecha) folio único con índice táctil fijo para saltar entre escritura, archivo y cabecera; en horizontal desde 900 px, doble página con 60% para escritura y ficha bibliográfica de dos columnas. Controles 44–48 px, tipografía de formularios 16 px o mayor, medallón compacto, adornos intactos, un solo scroll y sin reconstrucción del DOM al girar. Matriz ampliada con 768×1024, 834×1194, 1024×768 y 1194×834: 112 combinaciones de modales, incluyendo móvil y escritorio; verifica índice, geometría, acordeones y capturas. CI pendiente. No cambia persistencia.
