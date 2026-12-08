# Fase 00A — Inventario de persistencia y consumidores

Estado: auditoría estática ampliada. Baseline `35a61d16c05d1ec8f2bf4b02814dee16e359ce5a`. Fecha 2026-12-02. Sin acceso a cuentas ni datos reales; no equivale a confirmar reglas desplegadas o completar pruebas runtime. La búsqueda del árbol Git no estaba truncada. Se inspeccionaron user-data.js, research-notes-store.js, research-notes-model.js, firebase-client.js, profile.js, auth-page.js, account-menu.js, app.js, work-save-picker.js, author-save-picker.js, research-notes.js, private-analytics.js, private-analytics-listener.js, firestore.rules y el workflow/fixture del emulador. Inventario de adaptadores observados, no prueba formal de ausencia de escritores en todo el repo.

## Rutas existentes: conservar y cubrir explícitamente

Sea U = users/{uid}, P = U/projects/{projectId}. Todos los IDs existentes permanecen opacos. R = lectura/listado/suscripción; W = escritura; D = borrado. Referencias de líneas corresponden al baseline, no a versiones futuras.

| Ruta | Lectores/escritores observados | Riesgo / contrato a preservar |
|---|---|---|
| U | user-data.js L143–226 ensure/get/updateUserProfile, updateUserProfileShell; auth-page, account-menu, profile | Conservar campos de identidad, tema/shell, timestamps; no exigir schemaVersion a perfiles previos |
| U/library/{workId} | user-data.js L508–563 save/get/delete/subscribeLibrary; auth-page, profile, work-save-picker | ID de obra estable; guardar/retirar biblioteca no elimina notas históricas ni referencias citadas |
| U/workBibliographies/{workId} | user-data.js L524–536 subscribe/saveWorkBibliography; profile | Bibliografía personal y edición, separada de corpus público; no duplicar por página |
| U/savedAuthors/{authorId} | user-data.js L897–941 save/get/delete/subscribeSavedAuthors; auth-page, profile, author-save-picker | Identidad guardada y asignación conservadas |
| U/authorIdentityDecisions/{id} | user-data.js L784–861 save/subscribe decisiones de autor | Decisiones privadas, no transferir al índice público |
| P | user-data.js L227–344 subscribe/list/create/update/deleteProject; profile | researchQuestion ya existe; status active/paused/archived; deleting utilizado por borrado |
| P/subprojects/{id} | user-data.js L251–257, L345–420 list/subscribe/create/update/delete | No confundir subproyecto con página; preservar agrupación de lecturas |
| P/works/{workId} | user-data.js L565–675 getProjectWorkAssignments, attach/updatePresentation/detach/subscribe | La asignación tiene identidad propia dentro de P; detach no elimina notes |
| P/authors/{authorId} | user-data.js L676–783 getProjectAuthorAssignments, attach/detach/subscribe | Preservar relación autor/proyecto |
| P/notes/{noteId} | research-notes-store.js L26–91 subscribe/create/update/delete; research-notes.js | Nota V1 conserva captura bibliográfica y locator; create requiere obra asignada; transacción comprueba P |
| P/noteBoards/{noteId} | research-notes-store.js L93–115 subscribe/saveResearchBoardPosition y deleteResearchNote | Coordenadas separadas de contenido |
| P/noteLinks/{linkId} | research-notes-store.js L116–153 subscribe/save/deleteResearchLink; deleteResearchNote | Enlaces manuales y linkIds de extremos mantenidos transaccionalmente |

## Consumidores y ciclos de vida

- profile.js importa user-data con cache-bust y createResearchNotebook; listeners de proyectos, biblioteca, bibliografías, autores y decisiones de identidad; cambia suscripciones según P; borra proyecto en dos puntos de UI (L1572 y L3086).
- app.js L9265 importa user-data dinámicamente. work-save-picker.js L308/320 y author-save-picker.js L301/314 invocan runtime save/attach. El motor público puede escribir en biblioteca privada por acción explícita del usuario, aun sin abrir perfil o mesa. No hacer depender estos flujos del nuevo editor.
- auth-page.js L113/120 recupera acción pendiente de guardado al iniciar sesión; ensureUserProfile se llama durante autenticación. account-menu.js importa user-data dinámicamente y almacena indicios de sesión, no tratar esos indicios como autorización.
- firebase-client.js usa getFirestore(app) y browserLocalPersistence para Auth. No se observó activación explícita de caché persistente Firestore en ese módulo; persistencia de identidad no significa persistencia offline de contenido. Auditar almacenamiento de otros módulos y cachés antes de beta.
- research-notes.js usa store V1 y suscripciones al cambiar ámbito. Los modelos/atlas/tabloide son consumidores de esos datos; no crear un segundo almacén de notes.
- private-analytics.js usa Supabase; los nuevos módulos no deben importar o invocar analytics de contenido privado. Probar captura de red y filtros; no asegurar que todos los eventos históricos cumplen la futura política sin auditoría separada.

## Hallazgo de integridad ampliado

deleteProject marca deleting y recorre únicamente subprojects, works, authors y NOTE_COLLECTIONS. Los escritores de biblioteca/autores/subproyectos no usan todos la misma transacción de comprobación de proyecto que el cuaderno. attach/detach y actualización de fecha de proyecto son operaciones separadas. Una pestaña antigua con JS cacheado puede intentar el borrado tras activar workspace. No basta mejorar el botón nuevo: reglas deben rechazar la marca deleting del cliente legado para un proyecto protegido antes de que alcance el barrido. No activar el marcador hasta que rules y perfil compatible estén desplegados y verificados. Ver contrato físico y matriz de reglas.

## Evidencia existente y brechas

El workflow private-notebook-emulator.yml ejecuta notebook.test.mjs con demo-private-notebook; fixture incluye propietario, otra cuenta, no verificado, visitante, transacciones reales de repositorio, borrado y workBibliographies. Las pruebas actuales incluyen escrituras sintéticas con campos arbitrarios; al endurecer reglas, actualizar fixtures a contratos válidos y mantener negativas independientes, no debilitar expectativas. No se ejecutaron suites manualmente.

Pendiente 00A final: búsqueda exhaustiva de imports directos/indirectos y referencias de scripts de mantenimiento, confirmar cobertura de todas las rutas del despliegue real sin leer contenido privado, verificar clientes en caché y revisar consumo real por región/edición/plan. Bloquea G-S1; no bloquea diseñar shell y modelos con mocks una vez aprobada Fase 00.

## Revisión de cierre adicional
Ver evidencia dirigida y limitación de búsqueda masiva en [PHASE_00_REVIEW](WORKSPACE_PHASE_00_REVIEW_V1.md). Baseline main sin cambios al revisar; árbol no truncado, pero inspección exhaustiva de contenido pendiente. Confirmados writeBatch dinámico de decisiones de identidad y URLs versionadas de imports. No declarar ausencia de otros escritores ni verificar producción por inferencia.

## Contraste adicional 04B.2
Ver WORKSPACE_LEGACY_COMPAT_V1.md: APIs reales, IDs legacy, ledger dinámico y peor caso de borrado de nota con 30 vecinos. Lectura dirigida de account-menu/auth-page no identifica borrado de cuenta; inventario exhaustivo sigue pendiente. 10 escenarios de emulador nuevos, diferidos.

## 13B.1 — cierre de cobertura dirigida de escritores

Ancla 2a337aa, árbol no truncado. Inspección de user-data.js (perfil, biblioteca, bibliografías, savedAuthors, ledger batch 450, proyectos, subproyectos, works/authors y touch de raíz; deleteProject marca antes del sweep), research-notes-store.js (seis transacciones de nota, posición y enlaces), firebase-client.js (inicialización), local-candidate-writer.js (solo journal local), trusted-workspace-executor.js y firestore-workspace-session.js (fences transaccionales), workspace-reading-trusted-emulator.mjs (observa accountFence y projectFence junto a asignación), workspace-purge-emulator.mjs (único worker destructivo demo dedicado, fence y precondiciones). Inventario de árbol incluye src, research-vault, supabase, scripts y workflows; 1256 archivos de código/config por extensión en baseline. No se inspeccionó manualmente cada blob ni la configuración desplegada.

Se añade tripwire unitario sobre archivos Git de primera parte: nuevas referencias directas a SDK Firestore/Admin o REST, fuera de tres adaptadores runtime revisados, exigen revisión. Excluye fixtures QA/tests, vendor, data/assets/benchmark; no detecta ofuscación, SDK indirecto, procesos externos o secretos/configuración desplegada. No certifica ausencia exhaustiva de writers. Dos regresiones emulador invocan APIs legacy reales con fences (raíz activa aparente), comprueban snapshots intactos y ámbitos/cuentas independientes. Otra cubre inspect/enroll/update/detach privilegiados con tombstone malformado. No cambia lógica legacy ni reglas productivas; pruebas diferidas. El siguiente gate es una única validación acumulada autorizada antes de continuar a 13B.2. Falta exclusión de Admin arbitrario, lease distribuido, IAM, retención, configuración y costos reales; G-S1/G-S2/G7 siguen sin aprobación productiva.

## Integración I.6 — revisión del cuarto adaptador runtime

Ronda 48150529121 sobre cb58f66: el tripwire identificó profile-firebase-reader.js; unitarios 982/983, Core Health y Mobile UI 2045/2046 por el mismo caso. El adaptador se revisa expresamente antes de incorporarlo al inventario, sin excluirlo del escaneo. Importa solo collection/doc/getDocFromServer/getDocsFromServer/limit/query del SDK fijado 13.3.0; no contiene escritores, REST, listeners ni persistencia adicional. Entrada lazy desde profile.js tras verificación del token y flag false; captura objeto Auth actual y UID, comprueba identidad/verificación/AbortSignal antes y después de cada lectura, rechaza caché y escrituras pendientes. Se añade guard en frontera SDK: solo colecciones U/projects, U/library, P/works, P/notes con límite exacto 101 y documentos P; valida IDs y dueño. El modelo delimita proyectos por listado inicial y comprueba raíz antes/después de lecturas scoped. No hay snapshot transaccional, cancelación física de RPC ni verificación remota de revocación; las reglas productivas deben autorizar cada lectura y no están aprobadas. Coste inicial hasta 101 documentos, consulta personal hasta 101, consulta de proyecto hasta 103 lecturas documentales (sin afirmar facturación). Sin lecturas reales. Tripwire global permanece; nueva regresión restringe imports y operaciones del adaptador y otra prueba perímetro. No es prueba de ausencia de escritores indirectos. G-S1/G-S2/G7 siguen pendientes.

## Cierre V1 — servicio de escritura

Quinto punto de acceso SDK revisado: server/workspace/workspace-bootstrap.mjs, fuera del grafo del navegador; usa credencial ambiental y Auth del proyecto explícito, verifica revocación y entrega SDK únicamente al servicio transaccional existente. El servicio no debe compartir cuenta de ejecución con workers independientes. Las reglas candidatas server/workspace/firestore-release.rules conservan ramas legacy verificadas y eliminan todas las escrituras directas a registros Workspace, incluidas las mutaciones de revisión en la raíz. Se ejercitarán de nuevo los escritores legacy reales bajo esas reglas exactas. No se altera firestore.rules ni firebase.json. El marcador de release no acredita por sí solo reglas desplegadas ni IAM; sigue cerrado hasta verificación de infraestructura. No hay credenciales, endpoint ni despliegue nuevos.

## Cierre Spark (coste cero)

Sexto punto SDK revisado: spark-firestore-adapter.js, únicamente rutas users/{uid}/projects/{pid} o workspace/personal y wsPages/wsBlocks/wsRevisions, usuario Auth capturado, lecturas de servidor sin caché ni pendientes, query hasta 501, máximo tres escrituras por transacción, precondiciones de existencia leídas en la transacción, sin deleteDoc ni backend. El Web SDK no permite queries dentro de transacciones: los inventarios se comprueban mediante revisión de raíz/página y relecturas puntuales para estructura; el guardado comprueba revisión de cada bloque, no una captura global transaccional. Las reglas Spark son la autorización efectiva, no el adaptador. Los permisos de lectura de colecciones conocidas antes de activación permiten comprobar que estén vacías, no descubrir todos los descendientes u otros escritores; no se sobrescriben registros existentes. El informe previo de servidor Admin permanece como evidencia experimental, sin dependencia runtime. No activar hasta validar reglas exactas y confirmar Spark y ausencia de writers privilegiados. No facturación, Cloud Run ni recursos adicionales.
