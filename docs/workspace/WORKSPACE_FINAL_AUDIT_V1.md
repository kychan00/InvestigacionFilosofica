# Fase 13 — Auditoría de integración y preparación de validación

Corte 13A: revisión estática de contratos de 10–12 y límites de restauración. No es resultado de pruebas ni certificación. PR #426 sigue draft; feature desactivada. No merge, deploy, permisos o datos reales.

## Defectos concretos corregidos
1. Bloqueo A13: el decodificador Workspace V1 clasificaba citationRef V2 como versión desconocida a efectos de importación, aunque su evidencia sí tiene validador estricto. Añade clasificación archiveRestorable separada. Importación V1 genérica conserva restorable=false; solo el modo de archivo sintético admite V2 validada y remapea sourceSnapshot.workId. Cualquier otra versión desconocida bloquea la confirmación. No cambia el contrato writable de V1, reglas ni adaptadores productivos.
2. El repositorio de inspección de archivo se preparaba vacío pero no volvía a comprobarlo al confirmar. Se verifica el aislamiento tanto en prepare como commit y el ámbito importado queda paused/read-only. Sesiones no pueden escribir páginas en una copia de inspección. V1 ordinario permanece activo.
3. Selección de biblioteca por recorrido recursivo genérico permitía interpretar un objeto arbitrario de bloque desconocido como referencia. Solo se recorren rutas tipadas de workRef/citationRef V1 y definiciones/evidencias académicas; no se amplía biblioteca por payload desconocido.
4. Comparación de snapshot y proyección de cuaderno no cubría campos bibliográficos que la proyección omite. Se reconstruye y compara la bibliografía con el snapshot capturado, falla conflicto si cambia y cierra la proyección temporal.

Cinco regresiones adicionales escritas. Sin ejecución.

## Matriz de evidencia y bloqueos
- A01–A07 y A15/A16: evidencia histórica parcial en ejecución 47921544914 (78da107), 827 unitarios y 128 emulador; ambos navegadores y benchmarks. No prueba de HEAD actual. Revisar compatibilidad de lectura/autorización real y corpus.
- A08–A14: candidatos locales, pruebas nuevas sin ejecutar, no persistencia remota de registros avanzados. Verificar historiales, relaciones, V2, Markdown, revisión bibliográfica, archivo project V1/V2, privacidad, recuperación y continuidad del mismo editor.
- U01–U10/P01–P12: recorridos, accesibilidad, móvil y modos, cuatro temas y dos luminosidades; el smoke automatizado no sustituye la revisión humana ni tareas de usabilidad.
- G6: pendiente round trip reproducible de proyecto integral, datos reales no autorizados, restore actualmente inspección sintética; metadatos legacy y adjuntos fuera del contrato.
- G7/G-S2/G-S3: NOT_APPROVED. Persistencia autorizada integral, inventario de escritores, purga/cuenta y subcolecciones, concurrencia, límites/costos, revisión de configuración real, privacidad/retención, plan rollback y aprobación humana no demostrados. No habilitar beta por éxito del smoke.
- Última evidencia histórica 955 casos; acumulado escrito 1022 (67 adicionales unitarios pendientes), más nuevos escenarios Chromium/WebKit. Recuento de código, no resultados.

## Siguiente operación
Una única ronda acumulada del workflow workspace-validation.yml, sobre SHA exacto y solo mediante autorización explícita del mantenedor. Siete jobs: unitarios/sintaxis/benchmark memoria, emulador, dependencias, Chromium y WebKit editor, Chromium y WebKit persistente/SDK/IndexedDB. Recoger resultados y artefactos; si falla, diagnosticar y reparar sin relanzar hasta autorización. No confundir esta validación con suite general del repositorio o aprobación de producción. Mantener feature desactivada. Tras evidencia, decidir remanentes de integración y gates sin abrir funcionalidades nuevas.


## Ronda 47943717587 — 942113d (código de 4f332a3)

Resultado principal: 4/7 jobs (emulador, dependencias, persistencia Chromium/WebKit aprobados); unitarios y editor Chromium/WebKit fallaron. Los incidentales Core health y Mobile UI fallaron por las dos aserciones unitarias; Private notebook emulator pasó; UI Lab falló en ambos motores al cargar /shell. No se confunde con aprobación de gates ni se ejecuta un reintento.

Diagnóstico y corrección estática:
- Unitario CAS organización: compara el no-op con el objeto de la revisión vigente (se reconstruye snapshot inmutable al registrar reflexión), mantiene comprobación de igualdad estructural y referencia del estado completo.
- Suite general: test de Tabloide apuntaba a la implementación anterior; comprueba adaptador privado, sus puertos de suscripción/guardado y espera del guardado/guardia de revisión en el controlador extraído. Se mantienen aserciones de privacidad y eliminación.
- Chromium A13: /Importar investigación/ arrojaba Unsupported control type porque el constructor restringido no admite file; control nativo local explícito con accept JSON y texto accesible, sin ampliar fábrica. También reemplaza details/summary no admitidos al mostrar ausencias y establece dataset de bitácora mediante DOM (atributo data no permitido por fábrica). No envío de archivos.
- UI Lab /shell: servidor allowlist omitía dos dependencias de importación estática (notebook-citation-evidence y notebook-citation-details); se agregan solo rutas explícitas, no acceso general a archivos.
- WebKit: fallo de scrollWidth en matriz argumental (línea 442); log no identifica nodo ni ancho/tema. Reparación candidata: contener tamaños intrínsecos del contenido y controles nativos de vistas académicas mediante anchura acotada, flex vertical a 600px y contain:inline-size local, sin overflow:hidden ni relajar aserción. Smoke ahora informa dimensiones, ruta, tema, luminosidad y candidatos de desborde si vuelve a fallar. No se afirma causa DOM exacta ni solución verificada.

Pendiente repetir bajo autorización explícita, sin merge/deploy. Los cambios no activan producción ni modifican reglas. El número de casos unitarios no aumenta.

## Ronda 47945466565 — 0f23f9f (código de 3905a7a)

Evidencia principal: 894/894 unitarios y 128/128 emulador, dependencias y dos jobs persistentes aprobados (5/7 jobs). UI Lab, Mobile UI y Private notebook incidentales aprobados; Core health pasó regresión determinista pero falló git diff --check por línea vacía al EOF de workspace-notebook-read-emulator.mjs:41. Ambos editores fallaron solo por ancho a 320px:
- Chromium avanzó A13 y A14 (registro de reflexión, tarea y cambio de estado); línea 538, organización: scroll 832, columna principal 480px. CSS split anterior mantenía mínimos 480+320+gap mientras ResizeObserver todavía no había aplicado transición, o si se veta cambio con edición pendiente. Se cambia la variante split a flex-wrap con bases min(100%, mínimo), mantiene proporción 1/.65 y apila sin mover nodos. Sin ocultar contenido. Nuevo escenario comprueba desbordamiento y misma instancia de reflexión pendiente al reducir y ampliar.
- WebKit: scroll 347/client 320, default/light, atlas=1, línea 442 en historial argumental; ningún rectángulo fuera del viewport. No se identifica nodo exacto. Se acota tamaño intrínseco de selects, acorta etiqueta de categoría sin retirar opciones ni información y habilita diagnóstico de scroll interno. La medición del smoke se realiza después de tres frames para observar el ciclo ResizeObserver/rAF, con la misma aserción única y tolerancia 1px; no reintento ni espera por éxito.
- Se elimina únicamente línea vacía EOF del fixture emulador. No se modifica seguridad, datos, política de aceptación o CI.

Reparaciones candidatas sin ejecución. Mantener gates G6/G7/G-S2/G-S3 pendientes. Próxima validación solo por autorización explícita.

## Ronda 47950972523 — 6e101aa (código de 3135ede)

894/894 unitarios y 128/128 emulador; 5/7 jobs principales aprobados. Core health, UI Lab y Private notebook incidentales aprobados; Mobile UI: pending al consultar. Ambos smoke avanzaron todas las matrices de anchura anteriores y A14, incluido redimensionamiento con reflexión pendiente y restauración de copia con una tarea y tres entradas de bitácora. Ambos fallaron en la misma línea 570: el selector de botón «Cerrar consulta» no existe en la segunda consulta de escritura, abierta en modo full. El contrato de PresentationHost especifica «Volver al trabajo» para full. No hubo nuevo fallo de overflow en los pasos alcanzados; la ejecución no completó las aserciones finales de errores de página/red.

Reparación exclusiva de QA y documentación: verificar modo solicitado full, pulsar el botón real «Volver al trabajo», comprobar retirada y limpieza del panel restaurado, visibilidad, identidad y texto del único editor original, anchura y conservar aserciones finales de errores/red sin relajarlas. Sin cambios funcionales ni nuevas funcionalidades. No relanzar hasta autorización explícita. Gates de lanzamiento pendientes.

## Fase 13B.1 — bloqueo de ámbito independiente de raíz

Baseline efd6d70: 894+128 casos y 11/11 verificaciones aprobadas. Hallazgo estático: el ejecutor confiable y sesión emulador leían fence global, pero no workspaceLifecycle; reglas candidatas solo comprobaban tombstone en creación de proyecto y works. Una raíz reaparecida (por operador/error, no por permiso cliente normal) podía permitir operaciones. Se incorpora lectura transaccional de workspaceLifecycle en ejecución, reconciliación y sesión, fail closed incluso para fence malformado. Reglas candidatas: bloqueo de todas las escrituras project/personal y lecturas wsPages/wsBlocks/wsRevisions bajo tombstone. Lecturas legacy conservadas; no se cambia firestore.rules ni firebase.json. Se mantiene el contrato de activación y purga.

Dos casos unitarios nuevos y tres escenarios emulador escritos, no ejecutados. La estimación scopeFence=true añade acceso por escritura de ámbito (sin asumir caché), ledger de cuenta inalterado. Revisar presupuesto real con emulador: grandes lotes legacy y transacciones estructurales; nunca dividir una operación atómica para sortear límites. No cerrar G-S1/G-S2: falta inventario de descendientes, puerto de purga real aislado, writers privilegiados, configuración remota y aprobación. No beta, merge, deploy o CI.

## Fase 13B.1 — recorrido de descendientes

Se implementa scanner de inventario de solo lectura y puerto Admin SDK demo loopback con verificación de fence antes/después. Detecta descendientes huérfanos bajo perfiles/proyectos ausentes, clasifica rutas con la misma política del planificador de cuenta, devuelve hasta 50 hojas solo tras recorrido completo y falla cerrado ante desconocidos, cambios, límites o enumeración inválida. Corrige replay completed de ámbito: ausencia de raíz no sustituye escaneo fresco. Ver WORKSPACE_ACCOUNT_PURGE_V1.md. 8 unitarios y 5 escenarios emulador nuevos diferidos. No se implementó borrado real ni se afirma atomicidad de metadata; falta worker serializado, precondiciones y cobertura de writers. No CI ni producción.

## 13B.1 — ejecutor de purga aislado

Nuevo puerto Admin SDK exclusivo de proyectos demo-workspace-purge-* y host loopback. Identidad y reloj de reautenticación ficticios, confirmación exacta; no recibe UID, rutas, inventarios ni planes externos. Reutiliza los cuatro planificadores de inicio/paso de ámbito/cuenta y el scanner de metadatos. Cada paso toma un bloqueo en memoria compartido por instancias del proceso, verifica fences y raíz en transacción, lee existencia de cada documento enumerado en esa transacción, comprueba de nuevo ausencia de subcolecciones en cada destino y aplica precondición lastUpdateTime. Máximo 50 hojas más contador, lote final separado y solo con escaneo vacío. maxAttempts=1; tras staging cualquier error es ACK_UNKNOWN; nueva llamada explícita reconstruye observaciones sin repetir lista antigua. Cuenta llega como máximo a dataRemoved salvo job ya completado; no simula comprobación externa, no elimina Auth ni analítica. Tombstone permanece; los escritores ordinarios están bloqueados en candidata.

Limitaciones: el lock es de un proceso, no lease distribuido; metadata listCollections/listDocuments no participa en snapshot transaccional y Admin arbitrario puede eludir rules. Exclusión de writers privilegiados no coordinados es precondición del laboratorio, no garantía productiva. Lecturas de inventario hasta límite del scanner; no rendimiento medido ni política de retención aprobada. Siete escenarios emulador escritos y pendientes, no ejecución. Sin cambios de reglas, CI, producción, merge o deploy.

## 13B.1 — cierre de cobertura dirigida de escritores

Ancla 2a337aa, árbol no truncado. Inspección de user-data.js (perfil, biblioteca, bibliografías, savedAuthors, ledger batch 450, proyectos, subproyectos, works/authors y touch de raíz; deleteProject marca antes del sweep), research-notes-store.js (seis transacciones de nota, posición y enlaces), firebase-client.js (inicialización), local-candidate-writer.js (solo journal local), trusted-workspace-executor.js y firestore-workspace-session.js (fences transaccionales), workspace-reading-trusted-emulator.mjs (observa accountFence y projectFence junto a asignación), workspace-purge-emulator.mjs (único worker destructivo demo dedicado, fence y precondiciones). Inventario de árbol incluye src, research-vault, supabase, scripts y workflows; 1256 archivos de código/config por extensión en baseline. No se inspeccionó manualmente cada blob ni la configuración desplegada.

Se añade tripwire unitario sobre archivos Git de primera parte: nuevas referencias directas a SDK Firestore/Admin o REST, fuera de tres adaptadores runtime revisados, exigen revisión. Excluye fixtures QA/tests, vendor, data/assets/benchmark; no detecta ofuscación, SDK indirecto, procesos externos o secretos/configuración desplegada. No certifica ausencia exhaustiva de writers. Dos regresiones emulador invocan APIs legacy reales con fences (raíz activa aparente), comprueban snapshots intactos y ámbitos/cuentas independientes. Otra cubre inspect/enroll/update/detach privilegiados con tombstone malformado. No cambia lógica legacy ni reglas productivas; pruebas diferidas. El siguiente gate es una única validación acumulada autorizada antes de continuar a 13B.2. Falta exclusión de Admin arbitrario, lease distribuido, IAM, retención, configuración y costos reales; G-S1/G-S2/G7 siguen sin aprobación productiva.

## 13B.1 — Reparación de lectura de evidencia en pruebas de purga

Ronda 47974812736 (dcc6bb6, mismo código que 771ce06): 905/905 unitarios, 139/146 emulador, 6/7 jobs acumulados. Los siete fallos corresponden exclusivamente a workspace-purge.test.mjs (casos 81–87). withSecurityRulesDisabled resuelve void, por lo que el helper read devolvía undefined aun cuando la consulta del documento había concluido. Los resultados fallidos no acreditan todavía el estado persistido de los documentos. Se captura explícitamente el resultado dentro del callback, se consulta el servidor sin caché, se exige documento o null y se verifica el helper con raíz conocida y job ausente antes de empezar. Se conservan los siete escenarios y sus comprobaciones de datos/contadores; sin cambios en ejecutor, reglas, dependencias ni workflow. Validación pendiente de autorización, sin reintento automático, merge ni deploy.
