# Fase 05A — Cuaderno, citas y fuentes: proyección de solo lectura

Estado: primer corte aislado, no G5 aprobado. Baseline acumulada 04B.3: 9f391c5, run 47604889546 (598/598 unitarios, 84/84 emulador, ambos navegadores y benchmarks). No reabrir ni modificar recuperación estabilizada. Gates formales G3/G4, autorización real, seguridad y dispositivos físicos siguen pendientes.

## Inventario y decisiones

- Cuaderno actual: research-notes-model.js / research-notes-store.js. Canonical users/{uid}/projects/{projectId}/notes; source snapshot, body literal, type, locator, edition, bibliography, tags y relaciones. El store exige propietario verificado y proyecto activo para escrituras; no sustituirlo.
- Bibliografía existente: research-work-bibliography.js / research-citations-apa.js. Reutilizar, no inventar autores/ediciones ni crear copia persistente.
- Fuente library y asignación works tienen identidades tipadas independientes; referencias por ID, no título. IDs heredados permiten hasta 512 caracteres, mientras los bloques actuales requieren ASCII de hasta 128; reportar incompatibilidad sin rekey automático. Resolver migración explícita antes de producción.
- Notas V1 no tienen revisión entera obligatoria en create/update. No fabricar noteRevision, ni convertir updatedAt en revisión. El contrato actual permite ausencia de noteRevision; decidir captura y advertencias explícitas antes de emitir citationRef. Además, edition actual de bloque no conserva todos los campos de edición V1 (traductor, etiqueta, año original y URL); no perderlos silenciosamente.

## 05A.1

Adaptador notebook-projection.js: entrada de snapshot sintético explícito por cuenta y scope, sin Firebase, suscripciones reales o escrituras. Valida referencias con esquema existente, rechaza duplicados, aísla biblioteca de notas de proyecto, preserva cuerpo literal y metadatos, devuelve estado no disponible y diagnóstico de registros incompatibles. Límites provisionales 2,000 registros por colección y 8 MiB de proyección (no truncar). Keys del selector tipadas para colisiones entre biblioteca y asignación. Proyección inmutable de lectura, no segundo almacén. citationEvidence devuelve evidencia para futura captura explícita, sin generar bloque, conserva literal/fuente/edición/bibliografía/localizador y revisión null si ausente; retirada de lectura no borra evidencia. Sin acceso real ni prueba de seguridad multiusuario; etiqueta synthetic no es autorización. Nueve pruebas unitarias escritas, diferidas.

## Siguientes cortes

05A.2: contrato de snapshot de cita y compatibilidad con schema/codec/rules/export (no cambiar v1 silenciosamente); vista viva de noteRef y captura histórica diferenciadas. 05A.3: composición de catálogo con páginas y picker existente en fixture; preview de obra/nota, notas sin título y fuentes no disponibles. 05A.4: apertura inline/side/modal/full con PresentationHost, sin desmontar editor; cambios de nota en fixture, retirada de lectura y retorno de foco. 05B: adaptador de lectura owner-bound, alcance/cambio de cuenta, integración con cuaderno existente y emulador aislado; no activar producción sin gates. Casos A01–A04 y U/P pertinentes antes de G5.

No merge, deploy, cambios de datos ni ejecución de CI en este corte. Mantener PR único.

## 05A.2 — corte 1: captura académica revisable, sin escritura de bloque

Mobile UI regression 47604894177 aprobada (baseline 9f391c5). Todos los checks de esa revisión aprobados; no extrapolar a 05.

Contrato intermedio notebook-citation-capture.js, schemaVersion 1 kind notebookCitation, independiente del bloque citationRef. Conserva literal exacto (sin trim), sourceRef tipada de asignación original, noteRef, revisión solo si consta, snapshot de fuente, edición consultada completa (etiqueta, traductor, año, año original, editorial, URL), bibliografía y localizador. Ausencia de edición/bibliografía permanece null, no completar con el registro. Campos desconocidos o incompatibles, enlaces inseguros, identidad errónea y tamaño UTF-8 >32 KiB fallan sin pérdida silenciosa. APA reutiliza formatter existente únicamente como vista previa con advertencias, no certifica metadatos ni modifica literal; si no se especificó edición, advierte sobre ello. Disponibilidad de la obra se registra en revisión, no altera captura histórica. Requiere confirmación explícita y proyección refrescada de misma cuenta/ámbito; cambios de evidencia o disponibilidad exigen nueva revisión. La autoridad de refrescar debe residir en futuro puerto owner-bound. 10 unitarios escritos sin ejecutar.

### Matriz de compatibilidad: bloqueo de activación

| Superficie | Estado / trabajo siguiente |
|---|---|
| block-schema.js | citationRef v1 solo title/author/year/publisher/identifier; no agregar metadatos ocultos. Proponer v2 deliberado con captura validada, manteniendo v1 |
| rich-editor-projection.js | atomic ref, lectura hardcode typeVersion 1; revisar proyección y renderer/selección |
| firestore-record-codec.js | isKnownBlock y reglas candidate typeVersion==1; no habilitar v2 antes de revisar trusted executor/planes y reglas aisladas |
| workspace-markdown.js | v1 metadata parcial; v2 deberá exponer edición/traducción sin inventar datos, marcar metadatos incompletos |
| workspace-backup.js / workspace-import.js | unknown version no restaurable; remap de ref tipada y revisión explícita; snapshot histórico no debe reatribuirse a otra obra |
| structural-operation / block-document | creación y duplicado requieren revisión de versionado/operación y autorización; no inyectar captura por autosave |

No se convierte todavía a citationRef ni se habilita selector de citas nuevas. Siguiente 05A.2 corte 2: versionado y round-trip local, revisión de compatibilidad antes de cualquier escritura. No cambia schema existente, runtime productivo, reglas ni recuperación. [skip ci], sin merge/deploy.

## 05A.2 — corte 2: citationRef v2, lectura y exportación sin activación de escrituras

Separada validación estricta de evidencia al dominio (sin dependencia de aplicación). citationRef typeVersion 2 conserva el contrato de captura completo, confirmado explícitamente en confirmNotebookCitationBlock; descriptor no es una orden de inserción. validatePayload reconoce y valida v2, pero isKnownBlock conserva semántica de versión escribible V1: documento que contiene v2 queda solo lectura. No migrar v1 ni declarar v2 conocido por todas las rutas antes de completar guardias. El codec físico puede leer evidencia v2 validada, sigue rechazando codificar escritura; reglas candidate no modificadas. JSON conserva todos los datos y bloquea restauración de v2 con el mecanismo existente. Markdown y preview DOM reconocen v2 sin depender de la nota viva, presentan literal y metadatos consultados/registrados diferenciados, sin sustituir año de edición con año de catálogo, advierten sobre revisión ausente y carácter de solo lectura; JSON es la copia exacta. Cinco unitarios nuevos escritos (compatibilidad v1, modelo read-only, codec, respaldo/import y Markdown), no ejecutados. Siguiente 05A.2 corte 3: adaptador explícito de inserción local y proyección de editor con capacidad local separada de escritura remota; revisar operación estructural/codec/reglas e import mapping antes de habilitar persistencia. Sin CI, merge/deploy.

## 05A.2 — corte 3a: capacidad local explícita e inserción atómica

Se agrega createLocalNotebookBlockDocument, exclusivamente para el prototipo sintético, con UID y scope de proyecto explícitos. La fábrica normal conserva el bloqueo anterior de V2 y versiones futuras; isKnownBlock no cambia. El comando local notebookCitation exige confirmación y revisión refrescada, verifica identidad del documento, inserta mediante commit canónico y conserva typeVersion 2 en duplicación, archivo y undo/redo. El proyector rico usa la identidad atómica existente (sin evidencia editable en attrs); las transacciones ordinarias preservan el payload y rechazan contenido inyectado. NodeView V2 lee detalles históricos del modelo, sin resolver la nota viva ni asumir edition de V1. Cinco unitarios nuevos escritos, no ejecutados. No conectar esta fábrica a repositorios, ni habilitar codec de escritura, reglas, importación o datos reales. Pendiente: conectar fixture y acción visible de captura, validar selección/foco, revisar rutas de estructura y persistencia, y posteriormente picker/PresentationHost. [skip ci], sin merge/deploy.

## 05A.2 — corte 3b: revisión visual y continuidad local

Ruta loopback /notebook opt-in, fixture construido con el modelo real de notas y adaptador sintético. La fábrica normal, /shell, /performance y /persistent no cambian de capacidad. Panel inline reutiliza Button y tokens; captura lugar, selección y vector local, exige confirmar con proyección fresca y rechaza revisión obsoleta. Cancelar restaura selección en el mismo documento; insertar conserva selección de texto por identidad de bloque sin montar otro editor. V2 admite copia plana con literal y datos históricos (sin IDs de nota). Smoke ampliado para ambos motores: abrir/cancelar, selección/foco, 24 combinaciones tema/luz/ancho, confirmación, V1 coexistente, escritura, undo/redo y no red externa. Un unitario adicional escrito. No se ejecutó CI ni pruebas de navegador. Pendiente 3c: auditoría de rutas estructurales, codec e import mapping con bloqueo remoto conservado; picker y PresentationHost siguen posteriores. [skip ci], sin merge/deploy.

## 05A.2 — corte 3c: auditoría estática de fronteras de escritura y evidencia

Resultado de inspección (no aprobación de seguridad ni ejecución): la capacidad local sigue opt-in; isKnownBlock se mantiene en V1. Se detectó que el repositorio sintético permitía crear checkpoints nombrados sobre registros de versión no escribible, a diferencia del codec físico y planificador confiable. Se agrega guarda READ_ONLY antes de crear o repetir el checkpoint. No se amplía ningún permiso.

| Superficie | Resultado / decisión |
|---|---|
| Modelo local | Mover, duplicar, archivar y restaurar conservan payload V2 y typeVersion; split/join/edición de evidencia no admitidos. Identidad sintética no equivale a autorización. |
| structural-operation | Contrato cerrado sin notebookCitation, sin typeVersion/payload en insert, solo tipos ordinarios; vector completo rechaza cualquier versión no escribible, incluso archivada. |
| Planes físicos complejos, básicos y movimiento | Inventario completo y plan estructural V1; V2 rechazada antes de producir writes. Movimientos de páginas/metadatos no reescriben payload. |
| Guardado ordinario y checkpoint | validateBlockSave y planCheckpointRestore bloquean cita atómica; codec físico conserva lectura V2 y bloquea encodeBlockRecord/encodeCheckpointRecord. Repositorio sintético ahora bloquea checkpoint nombrado V2. |
| Rules candidatas | ordinarySave exige old.typeVersion==1; knownBlock exige V1 y se usa en cambios de estado/checkpoint. No se editaron rules. No prueba nueva de emulador ni afirmación de aislamiento de página completa: rules/planes de contenido por bloque no inspeccionan todos los vecinos. |
| JSON / Markdown / portapapeles | JSON conserva literal, edición y referencia tipada; Markdown y texto son presentaciones, no restauración exacta. Respaldo con V2 solo en historial también bloquea importación. |
| Import mapping | planWorkspaceImport detiene versiones no escribibles antes de reservar IDs. El remap V1 no es apto para V2: cambiar sourceRef.id sin revisar sourceSnapshot.workId rompería identidad. Futuro contrato deberá preservar procedencia histórica separada de vínculos locales, exigir revisión y nunca reasignar autoría silenciosamente. |

Siete unitarios nuevos escritos: rechazo en repositorio, contrato estructural, registros activos/archivados, planificadores físicos, checkpoint, respaldo histórico y movimiento local. No se ejecutan. No se habilita persistencia, restauración de respaldo V2 ni reglas nuevas. Para producción siguen pendientes presupuesto de reglas, autorización real, modelo explícito de remapeo y gate G5. Se puede avanzar al selector 05A.3 dentro del laboratorio aislado. [skip ci], sin merge/deploy.

## 05A.3 — corte 1: catálogo unificado de referencias y búsqueda contextual

Se incorpora createUnifiedReferenceCatalog como composición aislada y de solo lectura sobre árbol de páginas y proyección sintética del cuaderno. Identidad UID/ámbito y página visible verificadas en cada consulta/selección; claves tipadas page/workLibrary/workProject/note/capture, sin deduplicar por título ni mezclar asignación con biblioteca. Búsqueda normalizada por diacríticos solo en índice efímero, tokens AND por título, ruta, autor, cuerpo, localizador, edición, traductor y bibliografía; ranking determinista título primero, paginación explícita (50 por defecto, máximo 100) y consulta <=240 caracteres. Preview de texto limitado a 240 unidades; evidencia original intacta. Los resultados distinguen link y reviewCitation: selección fresca de cita devuelve revisión, nunca descriptor de escritura; confirmación existente sigue siendo obligatoria. Obra retirada admite revisión con advertencia; nota retirada, cuenta distinta y páginas ocultas impiden selección. Errores de registros heredados se exponen mediante issues; evidencia académica incompatible falla en revisión. Ocho unitarios nuevos escritos, no ejecutados.

No se sustituye aún el picker existente ni se conecta el catálogo al editor o a cuentas reales. Siguiente 05A.3 corte 2: integrar selector unificado en /notebook, paginación/búsqueda accesible, revisión de cita seleccionada y vínculos vivos mediante el catálogo, conservar selección/ancla y compatibilidad V1. [skip ci], sin merge/deploy.

## 05A.3 — corte 2: selector visual unificado en laboratorio

Componente reusable unified-reference-picker con búsqueda accesible, categoría, resultado, preview, estado vacío/error, paginación y cancelación; selección explícita diferenciada link/reviewCitation. En /notebook sustituye ambos disparadores previos por Buscar referencias; revisión de cita reutilizada con Volver a referencias (mantiene consulta/resultado), confirmación fresca y cancelación. Ancla y vector local impiden insertar tras cambios; selección/foco conservados mediante el mismo Tiptap. Nuevo comando unifiedReference solo permite vínculo V1 con catálogo sintético de identidad aceptada por fábrica local; nunca acepta captura como vínculo ni autoridad desde DOM. Resolver de fixture V1 separado de registros del cuaderno. /shell, /performance y /persistent conservan selector anterior. Dos unitarios nuevos; smoke ampliado a categorías, búsqueda, ida/vuelta, vínculo vivo y 24 layouts del selector (cobertura de revisión existente a recuperar en siguiente corte). No ejecutados. Pendiente 05A.3.3: casos de paginación, estados y anclas obsoletas en navegador; luego 05A.4 PresentationHost. Sin persistencia/merge/deploy, [skip ci].

## 05A.3 — corte 3: estados límite y continuidad

Catálogo expone pageId fijo y comando/controlador exige coincidencia de página además de cuenta/ámbito. Selector limpia búsqueda, resultados y preview al cerrar definitivamente; al regresar de revisión conserva selección y reconsulta. Error de referencia retirada/incompatible limpia la selección y no elige sustituto. Aviso dentro de panel cuando ancla/version cambian o edición pendiente; cancelar nunca restaura posición obsoleta. Fixture exclusivo /notebook añade 25 lecturas sintéticas para paginación real. Smoke preparado para paginación, estado vacío, Escape, reinicio, cambio de documento con selector abierto, 32 layouts del selector y 32 de revisión por motor (320/390/768/1440, cuatro temas, dos luminosidades). Dos pruebas unitarias nuevas escritas. Sin ejecutar; no se afirma validación visual. Próximo 05A.4: consulta flexible con PresentationHost, datos sintéticos y una instancia Tiptap. Sin cambios a recuperación persistente, reglas o producción. [skip ci], sin merge/deploy.
