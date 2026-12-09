# Roadmap maestro y criterios de salida

| Fase | Entregable | Gate |
|---|---|---|
| 00A | Inventario estático + completar escritores/rutas, baseline, dependencias | Informe reproducible; gaps identificados |
| 00B | Constitución, arquitectura, gobernanza, ADR, epistemología | Aprobación del mantenedor |
| 00C | Contratos físicos, seguridad, presupuesto y migración | ADR 013, matriz de reglas, plan emulador/rollback; aprobación |
| 01 | Shell detrás de flag, solo lectura | G1, no tocar persistencia |
| 02 | Árbol/páginas y modelo puro | G2, sin escrituras reales hasta 04 |
| 03 | Spike/editor básico | G3, ADR 004 aprobado |
| 04 | Repositorio, rules, CAS y recovery | G4 y G-S1, datos sintéticos |
| 05 | Cuaderno, citas y fuentes | G5, no duplicar datos |
| 06 | Lecturas y bibliografía | Ediciones, estados y citas preservados |
| 07 | Protocolo y plantillas | Pregunta existente, libertad metodológica |
| 08 | Conceptos y problemas | Definiciones y provenance |
| 09 | Posiciones, argumentos, objeciones | Relaciones tipadas, sin metodología obligatoria |
| 10 | Atlas y Tabloide | Relación manual/afinidad separadas |
| 11 | Escritura y export | G6 backup restaurable; formatos académicos progresivos |
| 12 | Bitácora, tareas y organización | Contexto privado, sin calendario externo obligatorio |
| 13 | Auditoría, beta opt-in y release | G7, G-S2/G-S3, aprobación explícita |

Dependencias: 00 antes de 01; 01–03 pueden usar mocks sin escribir; 04 antes de cualquier escritura real; 05 antes de integración avanzada; G6 y seguridad antes de beta. Inicial utilizable = 01–05 + backup JSON/MD mínimo y gates de seguridad/portabilidad (adelantar slice de 11). V1 ampliada = resto. No publicar un MVP con backup incompleto ni confundir feature flag con seguridad.

## Estado inicial
00A inventario estático ampliado de rutas y consumidores, faltan comprobaciones exhaustivas; 00B propuesta versionada; 00C contrato físico y matriz de reglas/guardado/presupuesto propuestos. Pendientes aceptación, verificación completa de rutas, diseño operativo de purga y recuperación durable, límites medidos. 01–13 no iniciadas. Prohibido declarar 00 cerrada sin revisión del mantenedor, inventario completo, decisión física aprobada y riesgos críticos resueltos por diseño. La purga y recuperación persistente son además gates de beta, no funcionalidades ya implementadas. Sin ejecución de código, migración, tests runtime ni deploy en este expediente.

## Refinamiento 00C
Contratos de editor, navegación, recuperación/purga y casos académicos versionados. Restan revisión del mantenedor, inventario de escritores completo y cierre de decisiones 013/018/019 por diseño; 004 se decide con spike en 03, 020/021 antes de beta y cualquier activación persistente que dependa de ellas. No exigir resultados de spike para comenzar shell de solo lectura tras aprobar 00; no instalar ni desplegar en esta fase.

## Fundación compartida 01A
Antes de componer el shell 01, entregar primitives de UI, lifecycle, tokens, catálogo y casos aislados conforme [COMPONENT_ADOPTION](WORKSPACE_COMPONENT_ADOPTION_V1.md). Es una subfase de 01; conserva numeración y PR maestro. Las fases 02–12 deben consumir componentes existentes y documentar excepciones. No iniciar 01A hasta aprobación de 00.

## Gate transversal GOV-17
Desde 01A aplicar [USABILITY](WORKSPACE_USABILITY_V1.md). El shell debe mostrar orientación y accesos claros antes de añadir módulos; fases posteriores verifican consulta, escritura, retorno y concentración conforme U01–U10. No añadir complejidad visible por cada entidad técnica. Sin cambio en los gates de persistencia, beta o aprobación de 00.

## Gate transversal GOV-18
01A: primitives/host y selector con fixtures; 01: cuatro superficies de solo lectura y fallback responsive; 02: retorno de páginas; 03: spike de continuidad de editor; 04: recuperación y preferencias; 05+: adaptadores reales. Ejecutar P01–P12 por capacidad según [PRESENTATION_HOST](WORKSPACE_PRESENTATION_HOST_V1.md); no iniciar 01A antes de aprobación 00 ni activar modos sin evidencia.

## Revisión de cierre 00
Consultar [PHASE_00_REVIEW](WORKSPACE_PHASE_00_REVIEW_V1.md). Cierre pendiente D1 y aprobación del mantenedor; [IMPLEMENTATION_01A](WORKSPACE_IMPLEMENTATION_01A_V1.md) desglosa slices 01A.1–01A.5. Una excepción para prototipo aislado solo es válida si el mantenedor la autoriza explícitamente, sin datos reales, Firebase, cambios de perfil o deploy. No confundir excepción con cierre ni reducir gates de seguridad.

## Inicio aislado 01A.1
Excepción autorizada y registrada en PHASE_00_REVIEW; implementadas utilidades DOM/lifecycle y agregados tests específicos, aún sin veredicto de ejecución. No se conecta al shell, Firebase o páginas previas. Fase 00 no cerrada; 01A.2–01A.5 y 01–13 pendientes.

## Avance aislado 01A.2
Primitivas visuales y tokens compartidos añadidos; contratos y casos unitarios pendientes de ejecución. 01A.3–01A.5 y 01–13 pendientes; ninguna escritura ni despliegue.

## Avance aislado 01A.3
Contenedores y coordinación de overlays implementados inicialmente; casos unitarios añadidos, no ejecutados. 01A.4–01A.5 y 01–13 pendientes. No hay integración con producción.

## Avance aislado 01A.4
Sistema de apertura flexible inicial añadido; pendiente ejecución de casos unitarios y navegador, galería 01A.5. No se habilita navegación real ni edición persistente.

## Avance aislado 01A.5
Laboratorio integrado inicial y prueba HTTP añadidos; cinco slices implementados inicialmente, validación y cierre pendientes. 01 shell aún no iniciado. Ver UI_LAB y catálogo.

## Validación 01A — corte c6ba621
Los registros de deterministic-preflight confirman los 35 casos de workspace aprobados en el commit anterior. Se añade smoke independiente de Chromium/WebKit; resultado pendiente. Ver [evidencia y límites](WORKSPACE_VALIDATION_01A_V1.md). No implica cierre de 01A ni despliegue.

## Inicio de Fase 01
Base 01A validada automáticamente en e57958e (ver WORKSPACE_VALIDATION_01A_V1.md). Primera composición de shell de solo lectura en servidor local; ver WORKSPACE_SHELL_V1.md. Pruebas nuevas pendientes; 02 y persistencia no iniciadas.

## Fase 02A — páginas locales
Modelo de metadatos y jerarquías por ámbito, árbol reutilizable, operaciones locales y papelera implementados inicialmente. Ver WORKSPACE_PAGE_TREE_V1.md. Pruebas añadidas y diferidas según instrucción del mantenedor. Sin editor, datos reales ni persistencia.


## Fase 02B
Catálogo de plantillas, iconos, favoritos, recientes y accesos desde inicio implementados en memoria. La fase 02 tiene implementación local inicial; validación pendiente por pausa. Siguiente fase: 03A modelo canónico de bloques y spike de editor; no activar persistencia.

## Fase 03A — modelo de bloques
Registro de diez tipos, validación JSON y referencias, operaciones locales, inicialización única de plantillas y preview en páginas. Ver WORKSPACE_BLOCK_MODEL_V1.md. Once pruebas nuevas diferidas. Siguiente 03B prototipo de escritura y evaluación de adaptador; no se aprueba todavía ADR 004.

## 03B — primer corte
Adaptador nativo provisional y evaluación documental; escritura local, historial de texto y pruebas diferidas. Spike enriquecido, continuidad y G3 pendientes. Ver WORKSPACE_EDITOR_SPIKE_V1.md.

## 03B — implementación local y preparación de cierre
Tiptap elegido por mantenedor; shell experimental, alternativa nativa, transacciones, historial, referencias, consultas, listas, clipboard y recuperación locales. Auditorías estáticas y runners de G3 preparados; ver WORKSPACE_EDITOR_SPIKE_V1.md, WORKSPACE_G3_CLOSEOUT_V1.md y WORKSPACE_G3_DEPENDENCIES_V1.md. Validación acumulada diferida, lock pendiente, ADR 004/018 y G3 no aprobados. No iniciar persistencia real ni declarar cierre técnico.

## Preparación aislada 04A.1
Contrato de repositorio y adaptador sintético de CAS por bloque; ver WORKSPACE_PHASE_04_PREPARATION_V1.md. No se abre fase de escritura real, G3/ADR y seguridad pendientes. Pruebas diferidas.

## Inicio aislado 05A.1 — cuaderno, citas y fuentes

Validación acumulada de recuperación 04B.3 aprobada en 9f391c5 (598 unitarios, 84 emulador, ambos navegadores y benchmark); gates formales G3/G4 pendientes. Primer adaptador de lectura sintética del cuaderno existente; ver [WORKSPACE_NOTEBOOK_PROJECTION_V1.md](WORKSPACE_NOTEBOOK_PROJECTION_V1.md). No duplica almacén, no usa Firebase ni genera citas sin contrato de captura explícita. Tests diferidos, sin producción.

## Fase 05 — resultado de validación acumulada G5.11

Ejecución 47881474809 sobre 66ab2a9 (mismo código que 8ccf2a2): 713/713 unitarios, 98/98 emulador y 7/7 jobs, Chromium/WebKit con SDK real de emulador, sin reintentos. Cierre de reparación automatizada; G3/G4/G5 formales, dispositivos físicos y activación productiva no aprobados.

## Inicio aislado 06A.1 — lecturas y bibliografía

[Contrato de lectura](WORKSPACE_READING_PLAN_V1.md): rol, estado, página y total opcionales de asignación existente, identidad tipada, revisión local y progreso explícito. Fichas privadas y citas históricas intactas; sin persistencia. Ocho pruebas nuevas diferidas por política CI. Siguiente: 06A.2 proyección bibliográfica y procedencia, luego UI reutilizable.

## 06A.2 — proyección bibliográfica aislada

Vista sintética de asignaciones existentes y fichas privadas por ID exacto; procedencia registrada/privada diferenciada, consulta no establecida, APA existente sin fallback cruzado, incompatibilidad visible y advertencias de incompletitud. Diez pruebas nuevas diferidas. Siguiente 06A.3 vista y filtros; no cambios productivos ni aprobación de gates.

## 06A.3 — vista local de lecturas

/readings en laboratorio loopback: filtros, paginación, seguimiento local, consulta bibliográfica de solo lectura en PresentationHost y continuidad de Tiptap. Pruebas diferidas; próximo 06A.4.

## 06A.4a — contrato de revisión y exportación

Selección por identidad y procedencia, revisión fresca, exclusión explícita de incompletos, aceptación de advertencias, metadatos históricos sin literal. APA texto + manifiesto JSON en memoria; nueve unitarios diferidos. Siguiente 06A.4b interfaz de revisión/descarga; sin producción.

## 06A.4b — interfaz de revisión y entrega

Panel reutilizado en /readings, selección paginada, decisiones explícitas y advertencias, reconfirmación y descarga local APA/JSON, copia con fallback manual; escenario de navegador ampliado, diferido. Siguiente 06A.4c formatos de intercambio y auditoría.

## 06A.4c — intercambio académico local

APA HTML, BibTeX/BibLaTeX UTF-8, RIS y CSL-JSON desde revisión confirmada, sin IDs internos ni literal; siete unitarios y descargas en smoke diferidos. Siguiente: auditoría de integración 06A y diseño 06B; importadores externos no validados.

## 06A.5 — auditoría transversal (primer corte)

Inventario con fence de ámbito previo a datos, identidad/etiquetas diferenciadas, validación canónica, incidencias visibles, actualización estricta, paginación, DOI/URL verbatim y retirada de revisión obsoleta. Siete unitarios diferidos. Cierre estático adicional previo a 06B; no ejecutar CI ni activar producción.

## 06A.5b — recursos y propuesta de persistencia

Límites incrementales, revisión paginada y cierre reforzado; dos regresiones diferidas. [Diseño 06B](WORKSPACE_READING_PERSISTENCE_V1.md): wsReading en asignación existente, CAS/epoch y reglas explícitas; sin Firebase, migración ni producción. Próximo: 06B.1 contrato puro y simulación, con validación acumulada solo bajo autorización.

## 06B.1 — contrato puro y simulación

Inscripción separada sin borrador, epoch/revisión obligatorios, timestamps de frontera, CAS y no-op; simulación local de dos leases, revocación y recreación, 12 unitarios diferidos. Pendiente 06B.2a inventario de escritores, generación de encarnación y compatibilidad; ningún permiso ni escritura real.

## 06B.2a — inventario de compatibilidad

[Auditoría dirigida y estrategia de inscripción](WORKSPACE_READING_LEGACY_COMPAT_V1.md): separar concesión de works, preservar wsReading en escritores legacy, evitar replay tras restore; servicio confiable propuesto, no implementado. Siguiente 06B.2b candidata de compatibilidad y pruebas negativas diferidas. Sin reglas activas ni CI.

## 06B.2b — reglas de compatibilidad aisladas

Match works disjunto, preservación de wsReading y denegación de inscripción/CAS cliente, fences de cuenta/proyecto y lifecycle existente. Diez regresiones emulador escritas y diferidas, sin cambios en runtime ni reglas activas. Próximo 06B.2c inscripción/encarnación y restauración; pendiente validación autorizada.

## 06B.2c — contrato de inscripción confiable y retirada

[Plan candidato](WORKSPACE_READING_ENROLLMENT_V1.md): inscripción sin borrador, activación exacta, observaciones de cuenta/proyecto/fences, timestamp anidado servidor y detach con epoch/revisión; paused legible en simulación. 13 unitarios escritos y diferidos. Próximo 06B.2d puerto aislado emulador y auditoría de restore/detach; sin permisos nuevos ni producción.

## 06B.2d — puerto de transacción de lecturas (emulador)

Adaptador Admin SDK loopback/demo, epoch aleatorio por invocación, lectura transaccional de cinco documentos, actualización de mapa con timestamp servidor, detach CAS, inspección actual sin recibo histórico y ACK_UNKNOWN sin replay. Diez casos emulador escritos, diferidos. Sigue bloqueo de detach legado y restore; próximo 06B.2e auditoría de integración/compatibilidad y diseño de transición antes de 06B.3. Sin producción ni CI.

## 06B.2e — auditoría de integración (primer corte)

Corregidos estado editable vs inscribible, observaciones transaccionales por ruta, inspección actual y timestamp raíz atómico al retirar. Cuatro regresiones nuevas diferidas. [Plan de transición](WORKSPACE_READING_TRANSITION_V1.md) identifica bloqueo de detach legacy y restore; ningún permiso de cliente ampliado. Próximo 06B.3a lectura autorizada aislada, sin activación productiva; auditoría/validación de cierre aún pendiente.

## 06B.3a — proyección autorizada de seguimiento

Opt-in de sesión de cuaderno existente (solo emulador/proyecto): proyección de asignaciones exactas con estado unenrolled/ready/incompatible, progreso explícito y bloqueo total de escritura; activación/status comparados antes/después, SDK timestamp estricto y generación compartida. Cinco unitarios y un emulador escritos y diferidos. Siguiente 06B.3b fichas privadas por asignación y reconciliación de cambios; no UI, reglas o producción.

## 06B.3b — bibliografía autorizada por asignación

Núcleo compartido con 06A; opt-in de sesión, lectura puntual de fichas por ID, máximo 200 y concurrencia 8, cobertura exacta, relectura y comparación de asignaciones, guardias de generación; no instantánea atómica. Seis regresiones diferidas. Próximo 06B.3c interfaz de consulta y reconciliación visual, sin guardar ni exportación autorizada todavía. Sin CI/producción.


## 06B.3c.1 — interfaz de consulta autorizada (primer corte)

Vista compartida de lecturas y bibliografía, adaptador sin escritor vinculado a generación vigente y opt-in SDK de QA. Retirada en invalidación, estados desconocidos separados de campos explícitamente vacíos; mismo PresentationHost y editor. Cuatro unitarios diferidos. Próximo 06B.3c.2 fixture y escenarios browser de privacidad/reconciliación, auditoría de montaje; 06B.4 escritura y recuperación siguen pendientes. No CI ni producción.


## 06B.3c.2 — escenarios SDK de navegador

Fixture autorizada activada, escenario opt-in independiente después del original, relectura de cambios externos, retirada de DOM/campos retenidos, offline/reconnect, aislamiento de cuenta/proyecto, revocación y eliminación. Continuidad Tiptap y modos PresentationHost, sin controles de escritura. Escenario adicional en runner existente (ambos motores), no ejecutado ni contabilizado como unitario/emulador independiente. Próximo 06B.3c.3 auditoría visual y de ciclo de vida. Sin CI/producción.


## 06B.3c.3 — auditoría de interfaz y privacidad

Editor primero, estilos opt-in, apertura con guarda de generación, exclusión del selector, foco contextual, retirada de descendientes y manejo de montaje fallido. Dos unitarios nuevos y escenario SDK ampliado con 24 combinaciones visuales; no ejecutados. 06B.4a contrato de escritura y recuperación aislado; sin producción/CI.


## 06B.4a — contrato candidato de escritura autorizada

Plan update comparte frontera confiable y CAS existente, exige activación/epoch/revisión y cinco observaciones; mapa wsReading únicamente, timestamp anidado de servidor, no-op sin escritura. Intención de formulario ligada a generación vigente, sin escritor ni rebase automático. Doce unitarios diferidos. Próximo 06B.4b adaptador transaccional aislado y escenarios de concurrencia/ACK; 06B.4c recuperación. Sin CI ni producción.


## 06B.4b — adaptador transaccional de actualización

Extensión del puerto de emulador existente para update CAS; solo wsReading, timestamp servidor, no-op sin hook, ACK_UNKNOWN sin replay. Seis regresiones de emulador diferidas. Siguiente 06B.4c conflicto y recuperación. Sin CI, reglas ni producción.


## 06B.4c — recuperación de escrituras

Coordinador candidato de intención y revisión fresca bajo lease existente, comparación base/intención/actual, sin replay ni rebase automático, bloqueo ante identidad distinta y retiro al revocar. Ocho unitarios diferidos. Siguiente 06B.4d interfaz de edición y recuperación; sin CI ni producción.


## 06B.4d — interfaz de edición y recuperación

Vista compartida y panel de recuperación con puerto explícito de fixture en memoria; conflicto, ACK_UNKNOWN y nueva edición desde estado vigente, sin cambiar ruta SDK solo consulta. Escenario browser ampliado no ejecutado. Siguiente 06B.4e auditoría transversal. Sin CI/producción.


## 06B.4e — auditoría transversal y cierre de implementación 06B

Retirada antes del envío, guardas de relectura y revisión tras ACK, identidad en reapertura, foco y ajuste de campos; cuatro unitarios y ampliación browser diferidos. Cierre de alcance 06B candidato, no aprobación efectiva. Siguiente: validación acumulada previa autorización, diagnóstico/reparación de fallos antes de reintento. No se habilita producción; bloqueos de transición permanecen.


## Validación acumulada 06B — resultado y reparación

Run 47919304904 (143b957, mismo código que d76f686): 6/7 jobs, 827/827 unitarios y 128/128 emulador. WebKit SDK de lecturas falló por diferencia terminal de innerText durante presentación; snapshot DOM exacto sin sentinels de caret, identidad del editor y recuperación de borrador conservadas. Corrección estática sin reintento. Pendiente autorización para nueva validación; no merge/deploy.


## Validación 06B — cierre automatizado

Run 47921544914 sobre 78da107 (solo comentario de workflow respecto a aed4127): 7/7 jobs, 827/827 unitarios, 128/128 emulador, ambos navegadores y benchmarks. Gates formales y producción pendientes.

## Fase 07 — protocolo y plantillas

[Contrato local](WORKSPACE_PROTOCOL_V1.md): nueve enfoques optativos, formulación revisable sin tesis obligatoria, pregunta canónica Project.researchQuestion consultada sin duplicación, CAS e historial local acotado. Siete unitarios diferidos. Siguiente integración visual reutilizando Mesa y editor; sin nuevas subfases innecesarias, CI o producción.


## Fase 07 — cierre de implementación local

Panel opt-in en la Mesa de Trabajo de lecturas, nueve enfoques y campos opcionales, pregunta del proyecto consultada sin duplicar, guardado explícito e historial de formulaciones, cancelación y continuidad de Tiptap. Smoke ampliado (diferido); siete unitarios pendientes del corte previo. Siguiente 08 conceptos y problemas. Sin CI ni producción.


## Fase 08 — conceptos y problemas

[Contrato local](WORKSPACE_CONCEPTS_PROBLEMS_V1.md): definiciones atribuidas frente a reflexiones propias, fuente tipada y localizador declarado/desconocido; problemas independientes o vínculo a pregunta canónica, jerarquía opcional sin ciclos, CAS e historial acotado. Ocho unitarios diferidos. Siguiente integración visual local y 09; sin CI/producción.


## Fase 08 — cierre de implementación local

Registro y consulta de conceptos/problemas en la Mesa de lecturas opt-in, fuentes tipadas de la proyección existente, atribución declarada y reflexión diferenciada, revisión histórica de solo lectura y problema con pregunta vinculada. Smoke ampliado y ocho unitarios del corte anterior pendientes. Siguiente 09. Sin CI/producción.


## Fase 09 — posiciones, argumentos y objeciones

[Contrato local](WORKSPACE_ARGUMENTS_V1.md): posiciones y argumentos autónomos, premisas ordenadas y conclusión opcional, objeciones/respuestas con objeto preciso y relaciones dirigidas manuales, evidencia exacta y revisiones CAS. Ocho unitarios escritos y diferidos. Siguiente integración visual local y fase 10. Sin CI/producción.


## Fase 09 — cierre de implementación local

Panel de posiciones y argumentos, objeciones/respuestas con objeto explícito, fuentes y relaciones tipadas, premisas y conclusión opcionales, revisión CAS e historial, mismo editor. Smoke ampliado y ocho unitarios del corte anterior pendientes. Siguiente fase 10. Sin CI/producción.


## Fase 10 — Atlas y Tabloide, contrato local

[Proyección candidata e inventario](WORKSPACE_ATLAS_BOARD_V1.md): reutiliza afinidades y layout legacy; nodos y relaciones académicas tipadas, aceptación explícita con origen conservado localmente, conexiones propias, CAS y coordenadas originales. Ocho unitarios diferidos. Siguiente integración visual 10B. Sin CI/producción.


## Fase 10 — integración visual local

[Atlas y Tabloide](WORKSPACE_ATLAS_BOARD_V1.md): renderer y controlador existentes compartidos sin dependencia Firebase en fixture, consulta tipada en PresentationHost, afinidad aceptada y conexión propia, coordenadas de nota, un único editor. Smoke A11 ampliado y diferido; ocho unitarios del corte anterior pendientes. Siguiente fase 11. Sin CI/producción.


## Fase 11A — archivo de proyecto local

[Respaldo extendido](WORKSPACE_BACKUP_V1.md): envoltorio versionado sobre documento V1, fuentes intelectuales y notas, lecturas/fichas, pregunta, revisiones académicas y estado gráfico guardado con procedencia. Biblioteca solo referenciada, sin cuenta/autoridad; inspección no equivale a restauración. Ocho regresiones diferidas. Siguiente remapeo y restauración, escritura y revisión bibliográfica. Sin CI/producción.


## Fase 11B — restauración local

[Restauración no destructiva](WORKSPACE_BACKUP_V1.md): fixture nueva e independiente, IDs remapeados, validación de historiales, ciclos discursivos, pregunta, citas V2, referencias ausentes explícitas, relaciones/posiciones y lecturas restauradas, confirmación de un solo uso y recuperación separada. Diez regresiones diferidas. Siguiente escritura y exportación académica 11C. Sin CI/producción.


## Fase 11C — escritura y exportación local

[Escritura, bibliografía y restauración](WORKSPACE_BACKUP_V1.md): ruta /readings?writing=1, revisión bibliográfica con agrupación conservadora por declaración de edición, Markdown/JSON y plan de restauración mediante PresentationHost con un editor. Tres unitarios nuevos y A12/A13 diferidos. Fase 11 abordada localmente; siguiente 12 bitácora y tareas. Sin CI/producción.


## Fase 12 — bitácora y organización local

[Contrato y alcance](WORKSPACE_ORGANIZATION_V1.md): reflexión propia separada de evento técnico de tareas, fechas opcionales, estado/archivo reversible, CAS local, consulta única y continuidad de editor. Archivo project V2 con organization; V1 compatible. Diez unitarios y A14 diferidos. Fase 12 abordada como candidato sintético; siguiente 13 auditoría y gates. Sin CI/producción.


## Fase 13A — auditoría estática de integración

[Informe de auditoría](WORKSPACE_FINAL_AUDIT_V1.md): correcciones en clasificación de V2, aislamiento y read-only de restauración, selección tipada de biblioteca, comparación bibliográfica. Cinco regresiones nuevas diferidas; próxima operación única validación acumulada bajo autorización explícita. G6/G7/G-S2/G-S3 pendientes; no beta, CI ni producción.


Ronda 13 run 47943717587: 4/7 jobs. Fallos unitarios, editor Chromium/WebKit e incidentales diagnosticados y correcciones estáticas aplicadas; ver WORKSPACE_FINAL_AUDIT_V1.md. Sin reintento hasta autorización. Gates pendientes.

Ronda 13 47945466565: 1022/1022 casos unitarios/emulador, 5/7 jobs. Core health fallo de EOF; editor ambos motores ancho compacto. Reparación responsive y nueva regresión de reflexión pendiente; evidencia restante pendiente. Sin relanzamiento.

Ronda 13 47950972523: 1022/1022 unitarios/emulador, 5/7 jobs; ambas matrices responsive y restauración A14 alcanzadas. Fallo final común de selector de cierre en modo full; corregido smoke y añadidas aserciones de retirada/continuidad, sin cambios funcionales ni reintento. Core health aprobado. Ver auditoría.

13B.1: scope/account fences, descendant scan and dedicated purge executor implemented in isolated emulator; writer coverage regressions and first-party SDK inventory tripwire prepared. Next one authorized accumulated validation, then 13B.2. Production gates remain blocked.

13B.1 round 47974812736: 905/905 unit, 139/146 emulator, 6/7 accumulated jobs; seven purge tests stopped on a void-returning fixture read helper. Fixed server read/result capture and baseline checks without weakening assertions. No functional changes or rerun; await authorization.

## 13B.2 — cierre de validación aislada

Candidato 2dd0f9a: run 48117266353, 950/950 unitarios y 172/172 emulador, siete jobs acumulados aprobados. Core Health, Private Notebook y Mobile UI aprobados. UI Lab Chromium aprobado; WebKit cancelado durante instalación de dependencias y aprobado en el intento posterior (run 48117285361, job 147672526850). Cinco workflows / once verificaciones aprobados. El commit 7f71025 solo eliminó un espacio final. No se habilita producción.

## 13B.3 — primer corte: aislamiento del respaldo

El adaptador Admin SDK de laboratorio admite únicamente dos identidades fijas (Alice y Bob), credenciales de fixture separadas y ámbito derivado de la identidad del adaptador, nunca del JSON importado. Regresión de emulador con mismo ID de proyecto y de destino para ambas cuentas, rechazo de credenciales cruzadas, contenido y restauraciones independientes y originales intactos. Prueba escrita, ejecución diferida. No es autenticación real ni protección frente a un proceso privilegiado arbitrario; la capacidad inyectada en la UI todavía requiere vinculación comprobada al dueño y ciclo de vida de la cuenta. Pendientes: cierre seguro, solicitudes inciertas tras retiro, red/logs/retención y costos, accesibilidad y rollback. No CI, merge, despliegue ni reglas productivas.

## 13B.3 — segundo corte: vigencia de la sesión de respaldo

La capacidad UI de emulador se emite tras verificar la credencial de fixture y declara su dueño fijo. La sesión exige coincidencia de UID y señal de vida de cuenta/ámbito; revocación elimina solicitud/revisión en memoria, suprime respuestas tardías y retira la vista de escritura mediante su señal terminal. El cierre intenta limpieza y revocación independientemente. Cuatro unitarios nuevos y escenario de emulador existente ampliado, ejecución diferida. No se conserva el JSON tras retirar la sesión ni se promete cancelación de una transacción ya enviada. Reconciliación tras cierre, persistencia de identidad mínima sin contenido privado y montaje real siguen pendientes. No autenticación productiva, CI, merge ni despliegue.

## 13B.3 — tercer corte: recuperación de confirmación incierta

Registro en memoria explícitamente inyectado por dueño, una sola identidad pendiente por cuenta: proyecto de destino e ID de operación, sin archivo, título, credencial ni almacenamiento del navegador. Se reserva antes de enviar, se conserva ante cierre o ACK desconocido y se libera tras confirmación o rechazo definitivo previo a escritura. Reapertura con el mismo registro bloquea otra importación y consulta en el emulador solo la marca atómica de raíz, con fences de cuenta/ámbito; ausencia o incompatibilidad permanece incierta. Confirmación observada no equivale a comparar todo el contenido. UI reutilizada, sin replay automático. Cuatro unitarios y un escenario emulador nuevos, diferidos. Límites: no sobrevive recarga/pérdida del registro, no garantiza exclusión distribuida ni retención productiva; resolución operativa de una ausencia persistente y ciclo de vida del dueño real pendientes. No CI, merge ni despliegue.

## 13B.3 — cuarto corte: privacidad de errores y retención

Revisión dirigida de nueve fuentes, excepciones de respaldo sanitizadas por código acotado/mensaje fijo, incertidumbre conservada ante códigos desconocidos de restore; tripwire de sinks directos y dos regresiones de errores. Tres unitarios diferidos. Inventario de retención y analítica legacy en WORKSPACE_FINAL_AUDIT_V1.md; no se modifica telemetría existente ni se declara evidencia de red productiva. Pendientes pruebas integradas, política aprobada y purga externa. Siguiente auditoría de costos y límites, sin CI, merge ni despliegue.

## 13B.3 — quinto corte: presupuesto de operaciones de respaldo

Instrumentación agregada por llamada del emulador, captura/restauración/relectura/replay/consulta de marca; sin contenido ni persistencia de métricas, sin cambiar las comprobaciones de atomicidad. Cotas y límites en WORKSPACE_SAVE_AND_BUDGET_V1.md, no son factura real. Una regresión emulador nueva diferida. Próximo accesibilidad y dispositivos, luego rollback y validación acumulada. Sin CI, merge ni despliegue.

## 13B.3 — sexto corte: accesibilidad de escritura y respaldo

Botones nativos agrupados, sección vigente mediante aria-pressed, estado de trabajo aria-busy y anuncio atómico, encabezados de etapa enfocados tras acciones explícitas, sin mover foco en el montaje inicial. Navegación bloqueada durante operaciones pendientes; editor existente intacto. Estilos de foco/ajuste de títulos en laboratorio. Smoke A12/A13 ampliado con teclado, foco, cancelación, restauración y ancho 320 px, además de matriz previa; diferido en ambos motores. Ruta durable no montada en navegador: el smoke local no acredita su accesibilidad. Falta validación física y lector de pantalla; próximo rollback y revisión de cierre. Sin CI, merge ni despliegue.

## 13B.3 — séptimo corte: rollback no destructivo

Runbook candidato en WORKSPACE_FINAL_AUDIT_V1.md: contención, retirada de sesiones, barrera de escritores, conciliación, rollback compatible, recuperación aislada y reapertura aprobada. No confundir flags, estado académico, tombstones de purga ni respaldo V2 con rollback físico. Una regresión unitaria de shell deshabilitado (sin acceso a fixture/editor, mount false y destroy idempotente), diferida. No existe kill switch productivo ni barrera distribuida validada. Pendientes revisión estática de cierre y única ronda acumulada autorizada; G7/G-S2/G-S3 no aprobados. Sin CI, merge ni despliegue.

## 13B.3 — revisión de cierre

Protegidos marcadores de restore en reglas candidatas y activador; raíz restaurada incluye timestamp de activación compatible. Dos nuevas regresiones (unidad/emulador), diferidas. Ver WORKSPACE_FINAL_AUDIT_V1.md. Candidato listo para solicitar única validación acumulada autorizada; no equivale a aprobación productiva. Sin CI, merge ni despliegue.

## Integración I.1 — entrada de perfil reservada y cerrada

Base funcional validada 91a9d15: 1139/1139 Workspace, 2026/2026 regresión general (incluye unitarios Workspace), 12/12 jobs. 13B.3 cerrada en entorno aislado; revisión de lanzamiento no constituye aprobación productiva. Se reserva ruta privada mesa-de-trabajo en perfil, oculta por defecto y con destino vacío; flag de código false y composición autorizada ausente. Incluso un flag habilitado requiere una composición montada del mismo UID verificado; no se usa el shell sintético con datos privados. Hash reservado denegado vuelve a resumen. Tres unitarios escritos y diferidos. Sin carga del editor, nuevos estilos, datos, escritores o cambios de Firebase. Siguiente corte: diseñar/adaptar composición de perfil real, con sesión autorizada y solo lectura antes de escrituras. G1/G-S1/G7 pendientes; sin CI, merge ni despliegue.

## Integración I.2 — composición de consulta del perfil

Contenedor de perfil sin fixture, SDK ni editor, con navegación compartida, botones/tarjetas y slots de vista suministrados por código confiable. Solo aparecen rutas con fábrica disponible; home y retorno reutilizan el modelo de navegación. Montaje único, contexto de UID/proyecto, cancelación de vistas al cambiar ruta y retirada por AbortSignal; fallo de fábrica conserva ruta y mensaje fijo. Cuatro regresiones unitarias diferidas. Todavía no se importa ni monta desde profile.js: flag false, composición null; no se acredita identidad real por un UID inyectado. I.3 conectará ciclo de vida autorizado; PresentationHost y editor deberán reutilizarse en vistas concretas, no crearse en paralelo. Sin reglas, CI, merge ni despliegue.

## Integración I.3 — vigencia y ciclo de vida de perfil

Controlador de presentación conectado a puntos de retirada del perfil y preparado para onIdTokenChanged de Firebase Auth (solo si flag y proveedor existen). Verifica usuario actual por identidad, UID, claim email_verified y expiración de ID token antes de montar composición; generación cancelable, descarta resultados tardíos de verificación/fábrica, no muestra errores privados; retira DOM y cancela vigencia al cerrar sesión, recibir otro token, expirar o salir de página, y revalida al volver desde bfcache. No almacena tokens ni usa el watchdog legacy como autorización. Proveedor de vistas aún null y flag false: no se registra observador adicional ni se carga shell real. El token local no sustituye reglas, verificación de revocación del servidor ni autorización por ámbito; revocación remota no observada puede requerir refresh. Seis regresiones unitarias diferidas; expiración también cancela una fábrica pendiente y una emisión obsoleta no retira la cuenta vigente. Próximo I.4 estilos/temas, después I.5 proveedor autorizado de consultas. Sin CI, merge ni despliegue.

## Integración I.4 — apariencia heredada y geometría del perfil

Shell embebido sincroniza data-profile-shell/data-theme desde las preferencias existentes del perfil y el evento philosophythemechange; sin nueva configuración, almacenamiento, fuentes ni remontaje de vistas. Se enlazan cinco hojas CSS compartidas ya acotadas a if-ui-root/if-ws-shell; carga estática de estilos aun con feature apagada, sin inicializar editor ni proveedor. Distribución embebida por ancho de contenedor (56rem para dos columnas), con fallback compacto y estilos de foco; no altera geometría del laboratorio standalone. Regresión unitaria de cuatro apariencias por claro/oscuro, identidad de vista, normalización y retirada; pendiente ejecución. Falta evidencia visual dentro del perfil integrado, especialmente tablet/teclado físico; ampliar smoke en I.6. Flag false, proveedor null, sin datos, reglas, CI, merge ni despliegue.

## Integración I.5 — consultas canónicas de solo lectura (primer corte)

Proveedor lazy del perfil conectado a lifetime; flag false mantiene import y consultas desactivados. Reutiliza rutas users/{uid}/projects, library, projects/{id}/works y notes y contratos de identidad/nota existentes; no usa cache ni snapshots con escrituras pendientes, no duplica registros, no invoca escritores ni cambia reglas. Consultas puntuales con límite 101 (100 visibles y aviso parcial), sin listeners adicionales; proyectos iniciales delimitan ámbitos, chequeo de raíz antes/después de consulta scoped, guard de cuenta/generación antes/después de await; texto literal y fuente capturada en notas. Tarjetas y estados compartidos, navegación contextual desde proyecto, sin editor. No es snapshot transaccional ni reemplazo de fences/reglas productivas: el servidor debe autorizar y la baja remota requiere renovación/retirada observada. No se ha probado el SDK productivo ni se han leído datos reales. Cinco regresiones unitarias diferidas. Siguiente: cerrar integración I.5 con prueba de composición/browser y revisión de retiro de DOM, después I.6 validación autorizada. Sin CI, merge ni despliegue.

## Integración I.5 — cierre de composición y regresión de navegador

Contexto explícito de proyecto en obras y notas; retirada de scope antes del destructor para invalidar callbacks de navegación y evitar reentrada. Retirada directa de vista por señal de propietario y de ruta. Una regresión unitaria diferida y caso smoke adicional en ruta loopback /profile con puerto inyectado, dos cuentas ficticias, dos proyectos, respuesta pendiente, cambio de cuenta, literal como texto, navegación compacta a 320px y limpieza de DOM. Sin Firebase ni solicitudes externas en el fixture. Se verifica ancho de contenedor 800px en viewport 1440px. La interfaz productiva sigue con flag false: no se ha probado Firebase real ni autorización remota, no se acredita seguridad de datos productivos. I.6 requiere autorización explícita de ronda acumulada; sin CI, merge ni despliegue.

## Integración I.6 — reparación de inventario tras ronda autorizada

cb58f66, ejecución 48150529121: 982/983 unitarios, Core Health/Mobile UI 2045/2046; una misma causa: cuarto adaptador SDK no registrado. Revisión expresa en WORKSPACE_PERSISTENCE_INVENTORY_V1.md; se conserva tripwire global y se añade restricción de imports y guard de rutas/límite en frontera SDK, dos regresiones adicionales. Sin relanzamiento, sin modificación de reglas productivas, flag false. Otras verificaciones de la ronda original todavía deben concluir; no confundir reparación estática con validación verde.

## Integración I.6 — reparación de simuladores Auth del perfil

Ronda 48155994219 sobre 5c8225c: Workspace 985/985 unitarios y 176/176 emulador; Core Health 2048/2048; ambos motores de editor, persistencia y UI Lab, dependencias y Private Notebook aprobados. Mobile UI 2048/2048 en regresión general, pero timeout de arranque perfil en profile-bootstrap-smoke.mjs:167; inspección estática identifica import estático onIdTokenChanged introducido en I.3 ausente del módulo Auth simulado. También faltaba en research-notes-theme-smoke.mjs (paso posterior aún no ejecutado). Se completa el contrato de ambos stubs con contador de suscripción y rechazo explícito de lectura de token no esperada; smoke de arranque verifica flag apagado, link/panel ocultos, montaje vacío, cero observadores/lecturas y cero carga lazy del lector; se conservan timeout de 3000ms, aserciones de hidratación no bloqueante y errores de navegador, ampliando diagnóstico de timeout. Sin cambios de runtime, reglas, workflows ni dependencias; reparación estática pendiente de validación autorizada, sin relanzamiento ni merge/despliegue.

## Integración I.6 — cierre de etapa I

Candidato validado 20cdaf39810c724727576c2a794c996e0a34024c, 2026-12-08. Ronda 48158292140 y checks incidentales 48158305654 (Core Health), 48158305512 (Private Notebook), 48158305538 (UI Lab), 48158305613 (Mobile UI): 5/5 workflows y 12/12 jobs aprobados, 985/985 unitarios y 176/176 emulador, 2048/2048 regresión general (incluye unitarios Workspace, no sumar). Arranque del perfil y regresiones móviles aprobadas. Cierre I.1–I.6 para candidato, no autorización productiva. Flag false, reglas activas intactas, sin merge/deploy.

## Etapa II.1 — identidad de solicitud confiable (primer corte)

Contrato puro para futura frontera del servicio, sin SDK Admin, endpoint ni despliegue. Verificador inyectado por composición confiable, checkRevoked=true, identidad exclusivamente de claims verificados: aud/iss del proyecto configurado, uid=sub compatible con codec físico, email_verified booleano, timestamps en segundos validados y convertidos a ms, sin tenant no soportado, expiración comprobada después de await. Rechazo uniforme sin detalles del proveedor, token ni correo en actor. Cinco pruebas nuevas diferidas; no verificación de Firebase Admin real ni autorización de scope/escritura. Próximos cortes: composición de servicio aislado con verificador real en entorno dedicado, autorización de ámbito y barrera distribuida, transporte y reglas explícitas revisadas; conservar ejecutores QA existentes y flag false. Sin CI, merge ni despliegue.

## V1 — alcance congelado y cierre

Se detiene la expansión de fases. I.6 validado (20cdaf3, 1161/1161, 12/12 jobs). Objetivo de cierre: perfil privado real, navegación/consulta de proyectos y biblioteca, escritura de páginas con guardado confirmado y recarga, cuaderno/Atlas/Tabloide existentes, seguridad y compatibilidad antes de merge. No duplicar funciones ni declarar disponible un flujo ficticio. Reutilizar las interfaces legacy para creación/organización de investigación, biblioteca, notas, Atlas y Tabloide; el nuevo shell incluye accesos directos por proyecto, con comprobación de dueño y ciclo de vida. Se factoriza el núcleo de ejecutor y sesión transaccional existente sin relajar los contratos de emulador. server/workspace/workspace-admin-service.mjs compone verificador de identidad, SDK Admin inyectado, CAS, recibos, lecturas confirmadas y barrera de release transaccional externa a users. Servicio deshabilitado por defecto, no montado ni desplegado. El registro workspaceServiceControl/release no acredita reglas/IAM: debe provisionarse por operador solo después de verificación exacta de reglas, aislamiento del proyecto y escritores privilegiados. Solo ámbitos ya activados; falta conectar activación autorizada, transporte y editor en la interfaz real. Se escriben dos regresiones unitarias y una de emulador, sin ejecutar CI. No introducir más funcionalidades, no modificar reglas activas ni desplegar.

Cierre funcional: transporte HTTPS explícito y acotado, handler de servidor sin secretos/registro de contenido, activación mediante planificador existente bajo barrera de release, páginas conectadas al modelo/árbol/editor nativo ya existentes y controlador de guardado confirmado. Navegación bloqueada ante borrador, recuperación manual/copia/comparación y retiro al terminar sesión; renovación válida de la misma cuenta conserva el editor. El editor enriquecido Tiptap sigue intacto en QA; falta su bundle y revisión de integración, no se sustituye ni se afirma que está disponible en perfil. Endpoint null y flag false, reglas productivas intactas; sin CI ni despliegue. Escaneo de activación acotado a 16 colecciones y 500 referencias, metadatos no transaccionales; requiere reglas exactas y exclusión de Admin independientes antes de abrir barrera. Sin recuperación local persistente por defecto.

Evidencia preparada (no ejecutada): regresión browser de creación, inserción, guardado, bloqueo de navegación con borrador, reapertura y retiro mediante fixture en memoria; regresión de SDK Admin contra emulador con activación, creación de página libre, inserción, guardado y reapertura desde otra conexión; tres unitarias de transporte/handler y renovación de token. La lectura/escritura de páginas no se habilita hasta disponer del endpoint, aprobación de reglas exactas y configuración del servicio. No afirmar que fixture en memoria equivale a persistencia real.

Cierre V1: Tiptap se empaqueta desde editor-ui.mjs y las dependencias aisladas existentes (build-release.mjs, vendor/workspace/editor-v1.js, sin CDN adicional); el perfil usa el bundle local si disponible y mantiene el editor nativo como fallback. Reutiliza CAS, normaliza comandos de estructura y conserva candidato de edición en memoria. Se añade smoke del bundle en el perfil candidato y reglas de lanzamiento service-only separadas de las activas, con regresión de escritores legacy bajo reglas exactas. Bootstrap Admin con identidad ambiental, configuración explícita; paquete aislado sin credenciales. Las reglas, endpoint y servicio no se despliegan. La distribución generada no está versionada y debe construirse antes de publicar; no se ha construido ni ejecutado CI aquí. Pendiente evidencia de la ronda y configuración real (host, IAM, reglas, barrera). Sin nuevas fases.

Se deja arranque Node del servicio (server/workspace/start.mjs), explícitamente deshabilitado por defecto; sin cuenta de servicio, host elegido, secrets ni recursos provisionados. La prueba adicional de reglas exactas activa un proyecto ficticio, guarda una página mediante SDK Admin y verifica denegación de modificación directa. La comprobación legacy de integridad de wsPages usa lectura privilegiada únicamente en fixture, y exige denegación directa bajo reglas release. No se cambia firestore.rules ni firebase.json.

## V1 — cierre de validación automatizada

Ronda 48176274868 y cuatro incidentales (48176294124, 48176294117, 48176294178, 48176294184), commit 2df9bfe: 5/5 workflows, 12/12 jobs, 1199/1199 Workspace (997 unitarias,202 emulador), 2060/2060 regresión general, 154/154 UI Lab. Sin fallos, omisiones ni relanzamientos confirmados en suites Workspace. Mobile UI íntegro aprobado. Candidato funcional 401a44e sin cambios después de esta validación; se prepara únicamente el empaquetado Pages y el acta de lanzamiento en server/workspace/README.md. Build Pages completo pendiente, gate de dependencias NOT_APPROVED, configuración real de Firebase/IAM/host y prueba controlada pendientes. No aprobación de producción ni ampliación de alcance. PR draft, flag false, endpoint null, reglas activas intactas; sin CI, merge ni despliegue.

## Cierre V1 — infraestructura estrictamente gratuita

Decisión del mantenedor: solo GitHub Pages y Firebase Spark; sin Cloud Run, Blaze, billing ni backend. El perfil usa spark-firestore-adapter y spark-workspace-session, SDK web 13.3.0, lecturas confirmadas acotadas y transacciones de puntos; reutiliza codecs, planificadores y controlador de guardado. Alcance de escritura: activación acotada de raíz personal o proyecto existente, páginas libres de primer nivel, inserción de un bloque vacío, contenido CAS, archivo/restauración de un bloque con checkpoint. Sin subpáginas, plantillas atómicas, movimiento, duplicación, división/unión, conversión, purga ni funciones privilegiadas. Tiptap y fallback conservados; resto de módulos legacy. El backend anterior permanece evidencia experimental, no dependencia del perfil ni requisito de publicación. Las reglas Spark candidatas son separadas de las activas, protegen el marcador Spark y conservan rutas legacy; no se despliegan. No se afirma inventario completo de descendientes ni snapshot transaccional de consultas Web SDK; se verifica revisión de raíz/página y lecturas de puntos antes de escribir. No se habilita flag hasta publicar y comprobar reglas exactas. Sin CI, merge ni despliegue.

Evidencia Spark preparada: prueba del adaptador web real con SDK local inyectado contra firestore.spark.rules exactas, activación, página libre, contenido confirmado, reapertura, replay de guardado, conflicto CAS, archivado/restauración, personal, acceso ajeno/no verificado y fences. Se vuelven a ejercitar los escritores legacy reales bajo las reglas Spark. Se retiran acciones de bloque no disponibles en ambos editores; las operaciones complejas quedan fuera de la interfaz productiva y del contrato. Sin ejecución ni publicación.

Validación Spark 48182315494 (b1c4ea7): 998/998 unitarias, 228/229 emulador, 15/16 jobs y 8/9 workflows, todas las incidentales aprobadas, incluida Mobile UI. Único fallo: workspace-spark-session.test.mjs:43, deepStrictEqual entre payload canónico de prototipo nulo y literal de prototipo Object. Texto y negrita coinciden en log; la transacción previa confirmó revisión 2. Se corrige únicamente el valor esperado para comparar contra validatePayload (contrato canónico) tanto en confirmación como en reapertura; se preservan aserciones de replay y conflicto CAS posteriores, que quedaron sin ejecutarse en ese caso. No se cambian código de producción, reglas, configuración ni workflows. Reparación pendiente de nueva autorización para validar. Spark y GitHub Pages exclusivamente, sin facturación, sin merge ni despliegue.
