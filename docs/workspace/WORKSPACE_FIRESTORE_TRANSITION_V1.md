# Preparación de transición a Firestore — 04B.0
Estado: propuesta de integración, no autorización ni adaptador remoto. Base main 35a61d16c05d1ec8f2bf4b02814dee16e359ce5a, head de revisión 85f89e0a78a5c87a58f429601dea17b6d3530b6a. Consultados 2026-12-03. No acceso a proyecto desplegado ni datos privados. No modificar firestore.rules, firebase.json, índices, facturación, SDK, runtime existente o producción. G3/ADR y G-S1 pendientes.
## 1. Baseline contrastado
main conserva mismo SHA que inventario 00A. firestore.rules L5–16 exige UID y correo verificado, pero match recursivo bajo users permite cualquier escritura de ese propietario. Default deny global no anula allow coincidente. Reglas específicas nuevas serían insuficientes sin retirar permiso recursivo. Esto no demuestra una fuga entre cuentas; es brecha de integridad y de control de ciclo de vida dentro de cuenta.
firebase.json solo apunta a firestore.rules. js/firebase-client.js L24 getFirestore(app), no evidencia de persistentLocalCache en ese módulo. js/user-data.js L320–325 deleteProject espera updateDoc(deleting:true) antes de recorrer subprojects/works/authors/NOTE_COLLECTIONS. No barre ws*. Bloquear primer paso para proyecto protegido es requisito; no confiar en UI. js/research-notes-store.js tiene transacciones en L42,56,67,106,128,142. user-data.js L828 writeBatch de decisiones de autor. No se completa inventario exhaustivo por esta revisión dirigida.
## 2. Diferencias del contrato físico propuesto frente a 04A
| Operación | Datos/remoto candidato | Decisión pendiente |
|---|---|---|
| readTree | wsPages paginado, treeRevision en raíz existente | Revisión de árbol global (también metadatos), forma de contenedor y compatibilidad update legacy; no crear raíz sombra. |
| readPage | wsPages/{id} + wsBlocks por pageId; structureRevision en página | Carga completa hasta 500, orden rank+ID, distinguir archivados y ancestros; snapshot parcial no editable. |
| saveBlock | leer raíz/ciclo de vida, página/ancestros, bloque; CAS revision+1; timestamps servidor | Revisión de ancestros puede consumir presupuesto; esquema de payload profundo no se acredita por rules. |
| mutateStructure | página/structureRevision + registros afectados + wsRevisions | Vector completo de 04A no se debe copiar a transacción de 500 lecturas; diseñar lecturas acotadas sin perder CAS sobre vecinos/targets y sin confiar en consulta parcial. |
| mutateTree | raíz/treeRevision + páginas/vecinos + plantilla inicial | Separar revisión de metadata y estructura de contenido; preservar ID; contar raíz y bloques iniciales. No dividir una operación que deba ser atómica. |
| createCheckpoint | wsRevisions append-only con target y nombre | ID físico opaco compatible con path; snapshot histórico sin metadata de transporte; validar vínculo a revisión actual. |
| restoreCheckpoint | bloque + checkpoint previo y snapshot histórico | CAS, misma identidad/tipo, incremento; no restauración integral de página. |
| readBackup / import | snapshot consistente y ámbito nuevo | No asumir que consultas paginadas independientes forman un snapshot. Import masivo necesita protocolo de staging, visibilidad/rollback y protección de refs; no simular atomicidad de miles de docs. |
| recuperación manual | controlador local + nuevo CAS | Sin persistencia durable ni replay de operaciones del archivo. |
### Campos por resolver
- wsPages: alinear icon, favorite, outline, kind/templateId y structureRevision con modelo; schemaVersion y timestamps no presentes en dominio, adapter separa transporte. treeRevision propuesto en raíz; no usar revision genérica del Project si legacy no la mantiene. Definir precondición y protección de marcador monotónico.
- wsBlocks: ID deriva de doc path; pageId inmutable; lastOperationId, serverTimestamp, typeVersion, revision. Eliminar metadata de transporte al entrar al modelo estricto. Diferenciar clase de operación en replay (estructura/restore vs save) y confirmar identidad de operación en ack.
- wsRevisions: ID opaco de ruta distinto de clave compuesta JSON sintética; targetType/targetId/pageId, reason, label opcional, snapshot canónico, baseRevision/targetRevision, createdAt. Definir idempotencia acotada y retención. No permitir update/delete arbitrario cliente.
- Resolver coherencia de root status personal/project, schemaVersion/workspaceVersion; paused/archived solo lectura propuesta. No confiar en flags locales ni en UID del payload.
## 3. Presupuesto de reglas y transacciones
Docs oficiales: https://firebase.google.com/docs/firestore/security/rules-conditions ; https://firebase.google.com/docs/firestore/security/rules-structure ; https://firebase.google.com/docs/firestore/manage-data/transactions . Límite de accesos auxiliares get/exists/getAfter: 10 por operación y 20 por transacción/lote, además del límite individual; puede existir caché, no se presume. Transacciones leen antes de escribir, callbacks pueden repetirse, no ejecutar efectos externos en callback; fallo offline no equivale a commit. 
firestore-operation-budget.js es aritmética pura para revisar perfiles explícitos de llamadas. No ejecuta Firestore ni da permisos. Ejemplo ilustrativo: 16 cambios x 2 llamadas = 32, fuera de presupuesto; con reserva de 4 llamadas y 2 por cambio cabrían 8. Si se requiere raíz+cuenta+página+7 ancestros ya se alcanzan 10, antes de getAfter o referencia; no omitir controles para acomodar lote. No afirmar que 2 llamadas bastan o 8 sea un tamaño seguro real. Presupuesto de reglas no es número de lecturas facturadas ni latencia; medir emulador y fixture con reglas concretas. Límite sintético de 16 no es contrato remoto. Si operación no cabe, rechazar íntegra, rediseñar protocolo o mover a servicio confiable aprobado; no trocear split/join ni restauración atómica.
## 4. Orden de integración propuesto
A. Completar inventario de escritores/lectores y compatibilidad, revisar ADR 013/015/016/017/019/021 y G3. B. Diseñar rules candidatas fuera de archivo activo, con rutas legacy explícitas, marcadores protegidos, deny por defecto; revisar pruebas negativas y perfiles de acceso. C. Emulador aislado: casos owner/otro/no verificado/anónimo, lifecycle y legacy delete, CAS, replay, trashed ancestors, unknown paths, referencias y presupuesto. D. Adapter remoto bajo flag apagado y datos ficticios, convertir esquemas, paginación, transacciones, ack, session generation, backup/recuperación. E. Compatibilidad/rollback y purga privilegiada probada, presupuesto y consentimiento; solo tras aprobación despliegue de reglas y habilitación gradual, nunca activar marcador antes. No iniciar C/D en producción. Sin servicio de purga aprobado no beta persistente.
## 5. Matriz mínima de validación acumulada (no ejecutada)
| Área | Evidencia exigida |
|---|---|
| G3 | lock, licencias, vulnerabilidades, bundle, unitarios acumulados, Chromium/WebKit, IME, móvil/tablet físico |
| G-S1 | inventario exhaustivo, fixture legado válido, rules deny no bypass, dos cuentas, acceso raíz y subcolecciones, bloqueo de borrado y purga |
| G4 | transacciones reales emuladas, conflicto entre sesiones, replay tras ack perdido, contador CAS, presupuesto de peor caso, fallo offline |
| Portabilidad | round trip semántico, referencias externas verificadas, no sobrescritura, recuperación manual, archivo no cifrado advertido |
| Integración | adaptador no importa analytics/IA, ningún texto privado en logs, listeners cancelados, flag apagado conserva perfil |
## 6. Riesgos de la implementación sintética que requieren revisión antes del gate
Auditar normalización de checkpoints automáticos (metadata lastOperationId/updatedAt puede quedar en snapshot frente a codec estricto); remapeo de IDs con ranks empatados puede invertir orden relativo; revisar representación de Markdown y referencias no vinculadas; revisar firma real de createDocumentFromOutline y compatibilidad de fixtures; comprobar que control de recuperación no reutilice identidad antigua. Son hipótesis de revisión estática, no resultados de tests. No dar por aprobados 343 casos por estar escritos. Se añaden 12 casos del cálculo de presupuesto, diferidos. No correr suites ni instalar dependencias.

## 04B.1 — conversión aislada
Ver WORKSPACE_FIRESTORE_CODEC_V1.md: DTO físicos, rutas exactas, lectura de ciclo de vida, campos explícitos, separación dominio/transporte, timestamps confirmados normalizados y clase de operación para replay. Encode de fixtures no equivale a escritura SDK; reglas, índices y timestamps de servidor pendientes. 15 casos diferidos. Revisión estática confirma que el plan estructural ya elimina lastOperationId/updatedAt antes de construir checkpoints; no se modifica ese comportamiento. Sin SDK ni conexión.

## 04B.2 — rules candidatas iniciales
Ver WORKSPACE_RULES_CANDIDATE_V1.md. Candidata aislada sin wildcard permisivo, rutas legacy explícitas, marcador protegido, lectura Workspace y guardado ordinario acotado con ancestros y getAfter. Activación y estructura denegadas. 16 escenarios de emulador escritos y diferidos; sin instalación/compilación/ejecución. No modificar reglas activas ni configuración. Próximo: cobertura legacy real y completar invariantes estructurales. G-S1 pendiente.

## 04B.2 — tercer corte
Protocolo mínimo de archivo/restauración de un bloque en página raíz y checkpoint nombrado en jerarquía activa. Triple documento vinculado, historial exacto append-only, marcadores de transporte en página. 13 casos emulador + 2 codec sin ejecutar. No activar producción ni extender a estructura compleja sin presupuesto. Ver WORKSPACE_RULES_CANDIDATE_V1.md.

## 04B.2 — cuarto corte
Corrección estática de duplicación de servicio de rules; restauración histórica de contenido acotada mediante pareja atómica y fuente histórica existente, hasta seis niveles, sourceCheckpointId en codec. 9 escenarios emulador + 2 codec diferidos. No compilación, ejecución, activación o despliegue.

## 04B.2 — quinto corte
Creación mínima de página libre (raíz + página) y bloque vacío (página + bloque), contadores y marcadores vinculados, subpágina hasta ocho niveles para creación de página. Plantillas remotas, refs, movimientos, límites globales y activación pendientes. 12 escenarios emulador + 2 unitarios diferidos. Sin compilación, conexión ni despliegue.

## 04B.2 — sexto corte
Compilador atómico de plantillas con inventario completo y CAS, codec físico, 7/9 descriptores de escritura, timestamps de servidor separados. Requiere ejecutor confiable aprobado, no implementado. Denegación cliente conservada; 13 unitarios + 1 escenario emulador diferidos. Ver WORKSPACE_TEMPLATE_TRANSACTION_V1.md.

## 04B.2 — séptimo corte
Planificador puro para movimientos de subárboles y orden de bloques dentro de página con CAS e inventarios completos, validación de orden final y cambios mínimos, rebalanceo acotado. Ver WORKSPACE_MOVEMENT_TRANSACTION_V1.md. 13 unitarios diferidos; no cambios a rules ni ejecución real. Protocolo confiable compartido pendiente de aprobación.

## 04B.2 — octavo corte
Compilador puro de duplicate/split/join/convertSlash, CAS y comprobación de IDs nuevos, snapshots destructivos exactos con reservas de checkpoint distintas, escrituras mínimas en transacción única. 15 unitarios diferidos. Restauración de checkpoints complejos requiere ruta confiable; no ampliar rules cliente. Ver WORKSPACE_COMPLEX_STRUCTURE_TRANSACTION_V1.md.

## 04B.2 — noveno corte
Contrato común de ejecutor sintético con dispatch cerrado, identidad inyectada, lecturas propias antes de stage, reservas estables durante retry, validación de rutas/descriptores y ack conservador. 13 unitarios diferidos. No ejecutor remoto ni autorización real; restauración compleja, reconciliación durable y activación pendientes. Ver WORKSPACE_TRUSTED_EXECUTOR_V1.md.

## 04B.2 — décimo corte
Restauración de contenido histórico de bloque compatible por ejecutor sintético común, incluso checkpoint de split/join con ID opaco. CAS, fuente válida y par atómico con snapshot previo; sin cambios estructurales implícitos. 16 unitarios diferidos. Reconciliación durable, restauración estructural integral y activación pendientes.

## 04B.2 — undécimo corte
Recibo atómico de operación y reconciliación sintética read-only, huella de comando/actor/ámbito, replay explícito y ausencia incierta. Colección wsOperations propuesta, denegada al cliente. 12 unitarios diferidos; activación, retención/purga y puerto real pendientes. Ver WORKSPACE_OPERATION_RECEIPTS_V1.md.

## 04B.2 — duodécimo corte
Activación mínima sintética de proyecto existente/espacio personal con recibo en raíz, inventario explícito, preservación legacy y protección de nuevos marcadores en candidata. Corrección: rules vigentes aún recursivas; wsOperations denegada solo por candidata. 15 unitarios + 1 escenario emulador diferidos. Purga, tombstones/epoch y fence remoto pendientes. Ver WORKSPACE_ACTIVATION_V1.md.

## 04B.2 — décimo tercer corte
Planificadores de archivo/restauración y purga por ámbito: lock/job, lotes acotados, inventario y raíz al final, fence de recreación y wsOperations. 15 unitarios + 1 escenario emulador diferidos. Worker, cuenta global, epoch/retención y validación de reglas pendientes. Ver WORKSPACE_LIFECYCLE_V1.md.

## 04B.2 — décimo cuarto corte
Fence global externo de cuenta en candidata y puertos sintéticos; plan puro de inicio de purga, presupuesto sin caché, profundidad named 7/restore 5, preservación de gates legacy. 13 unitarios y 4 escenarios emulador diferidos. Ver WORKSPACE_ACCOUNT_FENCE_V1.md. Sin worker real ni reglas activas modificadas.

## 04B.2 — décimo quinto corte
Planificador/worker sintético de purga integral por hojas <=50, perfil al final, fase dataRemoved y evidencia externa separada antes de completed. Fence retenido, reanudación tras ack incierto. 18 unitarios diferidos. No SDK ni eliminación real. Ver WORKSPACE_ACCOUNT_PURGE_V1.md. Epoch/retención, inventario exhaustivo y orquestador real pendientes.
