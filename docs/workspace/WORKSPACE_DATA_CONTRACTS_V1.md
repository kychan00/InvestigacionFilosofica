# Contratos lógicos v0.1 (propuesta)

## Fuente de verdad y scope
Mantener users/{uid}/library/{workId}, savedAuthors, projects/{projectId}, subprojects, works, authors, notes, noteLinks, noteBoards y demás rutas reales. No reusar IDs por título. Se propone espacio por ámbito: users/{uid}/workspace/{scopeId} donde scopeId es un ID opaco y estable y el documento declara kind=personal|project, projectId nulo o válido; mapping único de proyecto. Colecciones hermanas planas pages, blocks, concepts, problems, positions, arguments, relations, revisions, tasks, journal; validar mapping y ciclo de vida. Alternativa: colecciones directas bajo project y scope personal separado. **Decisión física pendiente** hasta inventario de reglas y borrado; no implementar ambas ni crear un proyecto sombra. Los ejemplos siguientes son lógicos.

## Convenciones
ID opaco generado una vez; schemaVersion entero; revision entero creciente; createdAt/updatedAt servidor; owner/scope derivados del contexto y verificados, no confiados al payload; status active|archived|trashed; deletedAt solo cuando corresponda. No usar strings vacíos para fingir datos conocidos. Validar tipos y tamaño UTF-8 sin truncar texto. Rechazar escrituras de versiones desconocidas; lectura/exportación preserva campos desconocidos. No almacenar documento entero o árbol completo en un único doc; Firestore limita a 1 MiB (https://firebase.google.com/docs/firestore/quotas).

| Entidad | Campos específicos mínimos |
|---|---|
| Page | id, parentPageId|null, title, rank, status, revision, schemaVersion |
| Block | id, pageId, parentBlockId|null, rank, type, typeVersion, payload, revision |
| EntityRef | kind, scopeId, id; referencia heredada incluye projectId cuando aplica |
| Work/Edition | IDs existentes, metadatos y edición consultada; no deduplicar ediciones por título |
| Note/Citation | adaptador V1, fuente, localizador, literal/paráfrasis, captura y referencia a revisión |
| Problem | formulation, context, status, optional parentProblemId, revision |
| Concept | label, language, definitions con sourceRef y locator, tags |
| Position | problemRef, statement, attribution, evidenceRefs |
| Argument | kind, statement, ordered claims/premises, conclusion opcional, evidenceRefs |
| Relation | from, to, predicate, direction, origin manual/AI/heuristic, status suggested/accepted/rejected, evidenceRefs |
| Revision | targetRef, baseRevision, revision, snapshot/delta documentado, operationId |
| Task | title, targetRef opcional, status, dueDate opcional |
| JournalEntry | body, relatedRefs, date |
| Attachment | referencia externa validada; binarios fuera del MVP |

## Invariantes
Padres en mismo ámbito, sin ciclos, posición ordenada estable con desempate por ID. Reordenar no cambia ID; proteger movimientos concurrentes mediante revisión del contenedor. No referencias entre cuentas. En V1 enlaces entre ámbitos solo lectura y explícitos, o rechazados si no está resuelta su eliminación. Cita histórica conserva snapshot de edición y localizador aun si se quita una lectura; borrar nota referenciada produce marcador de referencia no disponible o exige confirmación, nunca elimina automáticamente escritos. Cuerpo de nota heredada se mantiene canónico; los bloques muestran una proyección. Nota libre inicial como bloque de reflexión; no crear nota V1 con fuente ficticia. La pregunta existente de Project es canónica para V1; Problem puede referirla, sin duplicar edición. No imponer una conclusión a cada argumento.

## Guardado
Operación con operationId estable, expectedRevision, target, payload validado; transacción verifica existencia, scope activo y revisión. Ante desajuste: conservar borrador y ofrecer comparar/restaurar/duplicar; nunca last-write-wins silencioso. Reintento idempotente con registro acotado. Revisiones y borrador pendiente no son lo mismo. Ordenamiento, límites iniciales y estrategia de snapshots deben medirse en spike. Sin persistencia offline durable por defecto; si se evalúa, requiere consentimiento y aislamiento por UID.

## Registro de bloques
Iniciales: paragraph, heading, list, quoteText, divider, todo, pageRef, workRef, noteRef, citationRef. Cada tipo define validator, renderer, editor adapter, serialization, migrations y fallback. Tipos especializados se agregan después. Payload es JSON estructurado validado y no HTML ejecutable. Referencias rotas se muestran como tales, sin redireccionar a otra cuenta.
