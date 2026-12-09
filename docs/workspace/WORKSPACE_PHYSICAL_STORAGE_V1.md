# Fase 00C — Contrato físico propuesto

Estado: diseño listo para revisión del mantenedor, no migración. Concreta WS-ADR-013; prevalece sobre las dos alternativas del contrato lógico. Se adopta como propuesta la ubicación directa bajo proyecto, evitando un proyecto sombra, más un ámbito personal fijo. Los nombres ws* son nuevos y reservados; ningún cambio sobre rutas existentes durante 00.

## Rutas

- Proyecto: users/{uid}/projects/{projectId} es la raíz existente y autoridad de ciclo de vida. Se incorpora en fase 04 un marcador workspaceVersion=1 irreversible mediante cliente una vez activado. No crear otra entidad Project. Pregunta de investigación existente sigue siendo canónica.
- Personal: users/{uid}/workspace/personal es raíz nueva, con schemaVersion=1 y status active|archived|purging. Páginas libres no requieren proyecto.
- Preferencias de la mesa: users/{uid}/workspace/settings, sin subcolecciones; último ámbito/página, paneles y opciones, nunca texto intelectual. El tema continúa en el perfil existente.
- Bajo cada raíz de contenido anterior (proyecto o personal), colecciones planas wsPages, wsBlocks, wsProblems, wsConcepts, wsPositions, wsArguments, wsRelations, wsTasks, wsJournal, wsRevisions. V1 inicial implementa solo wsPages, wsBlocks y revisiones necesarias; las demás se reservan, no conceder permiso hasta su fase. No guardar un segundo copy de notas, obras, citas o posiciones 2D. wsRelations no reemplaza noteLinks; adaptador proyecta relaciones del cuaderno.

## Esquemas mínimos para V1 inicial

Cada documento nuevo: schemaVersion=1, revision >=1 entero, createdAt, updatedAt, status active|trashed. El ID es el de la ruta, no editable; owner/scope se derivan de ruta. Timestamps servidor; validar server timestamp en commit; lista blanca por tipo, payload limitado y ningún secreto. Prefijos no son un permiso.

| Colección | Campos específicos |
|---|---|
| wsPages | title, parentPageId:null o id, rank entero seguro, kind:free o template, templateId opcional, structureRevision >=1 |
| wsBlocks | pageId inmutable en V1 inicial, rank, type, typeVersion=1, payload JSON validado, lastOperationId |
| wsRevisions | targetType:page o block, targetId, baseRevision, targetRevision, snapshot de checkpoint, reason, createdAt; append-only por cliente, no contiene datos de otra cuenta |
| workspace/settings | schemaVersion, lastScope (personal o projectId), lastPageId, panel prefs; IDs opcionales; reparar refs inexistentes sin afectar contenido |

V1 inicial: bloques planos; listas anidadas son contenido del bloque, no jerarquía de documentos. Bloque trasladado a otra página se duplica por acción explícita y se archiva el original tras confirmación; movimiento atómico entre páginas es extensión posterior. Page parent permite jerarquía hasta 8 niveles. rank entero seguro con huecos de 1024, orden por rank e ID; si huecos agotados, normalizar un segmento acotado de hermanos mediante transacción y structureRevision; no reescribir todo el árbol. Probar límite real del lote y llamadas de reglas antes de habilitar. No prometer aciclicidad global desde rules: comprobar ruta de ancestros en transacción de cliente, rechazar cambios cíclicos en modelo y renderizar con visited set/límite; la integridad estricta frente a propietario malicioso requeriría un servicio de confianza. Ningún ciclo concede acceso a otro UID.

## Referencias académicas

EntityRef = {kind, scopeKind, projectId? (solo proyecto), id}; U inferido de auth, nunca del contenido. workLibrary y bibliography pueden referir U/library o U/workBibliographies por ID y solo owner; asignación workProject y note requieren P, con verificación local de relación/lectura. Las refs a páginas, notas y conceptos de proyecto distinto quedan fuera de V1 inicial, salvo referencias bibliográficas de biblioteca común; no crear dependencias de borrado entre proyectos. Bloques noteRef/workRef muestran vista del objeto existente, no editan el cuerpo de nota mediante el editor. citationRef es captura deliberada de texto exacto, autoría, edición, locator y ref opcional a nota/revisión; no se actualiza silenciosamente si la nota cambia. Una ref borrada se muestra no disponible, nunca se reidentifica por título. Retirar lectura no invalida una cita capturada. Reflexión libre = paragraph con tipo semántico optativo; no generar fuente V1 ficticia.

## Consultas y límites de producto iniciales (propuestos, no cuotas comprobadas)

Páginas: 50 por query, cursor estable; bloques: 100 por query, solo página seleccionada; tope operativo por página 500 bloques; título 240 caracteres, bloque 32 KiB de JSON UTF-8, backup 20 MiB/archivo sin binarios, profundidad 8. Valores iniciales sujetos a spike, no truncar ni impedir exportación de datos previos que excedan límites. No intentar cargar todo al inicio. Índices: pages parentPageId+status+rank; blocks pageId+status+rank; revisions targetType+targetId+createdAt; ajustar al SDK y query reales en 04. Evitar indexar cuerpo/payload/snapshot no consultados. Búsqueda local de contenido cargado y futuras consultas paginadas, no indexación pública de texto privado.

## Protección del proyecto existente

Activación transaccional requiere P existente, !deleting, status no archivado, sesión verificada; marca workspaceVersion de forma monotónica y crea estado mínimo si procede. Rules deniegan que un cliente antiguo establezca deleting=true o borre raíz protegida. Clientes nuevos usan archive/restore sin destruir contenido. Proyecto legado sin marca conserva su flujo anterior, ajustado para impedir nuevas escrituras mientras deleting. No activar workspaceVersion en producción hasta implementar mecanismo de purga confiable descrito en WORKSPACE_RULES_MATRIX_V1.md y garantizar acceso desde perfil anterior. No exigir bandera para leer datos previamente guardados.

Decisión de arquitectura propuesta: Firestore directo con reglas exactas para escrituras normales; la purga integral y borrado de cuenta son operaciones privilegiadas de alcance mínimo, pendientes de ADR y despliegue controlado. No se introduce backend permanente para editor; si el servicio de purga no es aprobado, no se libera beta persistente.

## Refinamiento del editor
El límite de 100 bloques por consulta es paginación, no límite del documento editable. La instancia de editor no se habilita hasta cargar todos los bloques activos de página (hasta tope operativo de 500). Fallo o exceso: modo solo lectura con recuperación/exportación, no guardar proyección parcial. Split/merge/reordenamiento usa operación estructural atómica y revisión de contenedor; no inferir borrados de elementos ausentes por paginación. Ver [EDITOR_CONTRACT](WORKSPACE_EDITOR_CONTRACT_V1.md).

## Refinamiento 04B.2 — activación
Ver WORKSPACE_ACTIVATION_V1.md. Marcadores workspaceActivationId/workspaceActivatedAt, alta personal o update mínimo de proyecto activo existente, raíz inicialmente vacía, inventario de descendientes y fence obligatorios. wsOperations reservado para recibos del futuro ejecutor, incluido en purga. No activar bajo reglas recursivas vigentes. No se implementa puerto remoto ni tombstone/epoch todavía.

## 13B.2 — protocolo durable candidato

Primera integración aislada: colección project-only wsProtocol, head {schemaVersion:1,activationId,revision,updatedAt} y r0..r49 {schemaVersion:1,revision,state,operationId,createdAt}. Inicialización diferida: sin documentos, lectura devuelve protocolo libre vacío; primera revisión crea r0+r1+head atómicamente. Revisiones siguientes append-only + CAS de head. IDs de operación en historial, replay exacto no escribe ni confunde revisión histórica con actual. No-op no genera recibo ni historial. Pregunta canónica se lee de Project y nunca se duplica. Reutiliza modelo y límites existentes (50 estados, 32KiB por estado), inventario completo máximo 51 documentos; falla cerrado ante formato desconocido. SDK Admin dedicado demo-workspace-protocol-* loopback, identidad fija de fixture, transacción lee fences y raíz; candidata deniega acceso directo a nueva colección. wsProtocol se incluye en purga de proyecto/cuenta, no personal. No hay montaje UI, servicio productivo, migración, export/import durable de todos los módulos ni autenticación real. Seis casos unitarios y cinco emulador preparados, no ejecutados. Pendiente medir costo de historial, integrar control de borradores y módulos restantes. Sin cambio de reglas activas, CI, merge ni deploy.

## 13B.2 — conceptos, problemas, posiciones y argumentos durables

Colecciones reservadas wsConcepts/wsProblems/wsPositions/wsArguments (solo proyecto): cabecera id~head y revisiones inmutables id~N; generación de activación, CAS, IDs de operación únicos entre registros académicos, replay exacto con revisión actual diferenciada, no-op sin recibo. Reutiliza modelos de fase 08/09 para validar reconstrucción y nuevas operaciones, no duplica fuente ni relaciones (derivadas de links explícitos); admite evidencia histórica desaparecida sin permitir atribuciones nuevas a fuente ausente. Puerto Admin exclusivo demo-workspace-academic-* loopback, lee fences, raíz, inventario y colecciones canónicas en transacción. Candidata deniega cliente directo; nuevas rutas incluidas en purga de cuenta y proyecto, no personal. Límite de laboratorio 1000 documentos académicos y 200 por colección de fuentes, sin truncamiento silencioso; costos no medidos, no solución de escala productiva. Historial completo se rehidrata en cada operación; futura optimización no debe debilitar CAS o evidencia. Seis pruebas unitarias y cinco de emulador escritas, diferidas. No integración de interfaz ni autorización real. No CI, merge, deploy o reglas activas.

## 13B.2 — organización durable candidata

wsTasks (tarea actual con orden estable), wsJournal (entrada inmutable) y wsOrganization (head y recibos op-{id}) son colecciones planas solo de proyecto. Reutiliza createSyntheticResearchOrganization/validateOrganizationArchive para validar y reproducir comandos efectivos, comprobar materialización y conservar distinción reflexión/evento técnico. CAS global y de tarea, recibo de operación exacto, máximo 4 escrituras atómicas; no-op sin recibo. Recibos contienen comandos privados y duplican parte del contenido para reproducción exacta; no son telemetría ni exportación pública. Límites explícitos adicionales: 1000 operaciones efectivas, 4MiB de comandos, 2501 documentos, 12000 bytes por comando; IDs de operación deben admitir prefijo op- en ID físico. Sin truncar ni descartar información. Historial y proyección rehidratados por operación; costo/latencia y política de retención pendientes. Admin SDK demo-workspace-organization-* loopback, credencial fija, lee fences y raíz en transacción. Cliente directo denegado por candidata; rutas incluidas en purga de cuenta/proyecto, no personal. Seis unitarios y cinco escenarios emulador escritos, diferidos. Sin conexión UI, datos reales, cambios de reglas activas, CI, merge ni deploy.
