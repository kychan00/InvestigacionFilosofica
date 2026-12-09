# Research Workspace V1 — Fase 00

Fecha: 2026-12-02. Estado: arquitectura en revisión; 01A.1 aislada en implementación, sin persistencia ni despliegue.
Baseline de auditoría: `35a61d16c05d1ec8f2bf4b02814dee16e359ce5a` (main). PR maestro en rama feature/research-workspace-v1; no merge automático.

La Mesa de Trabajo amplía el perfil privado sin sustituir el motor público, la biblioteca, los proyectos, el cuaderno, el Tabloide 2D ni los Atlas. Leer en este orden:
1. [Constitución](WORKSPACE_CHARTER_V1.md) y [gobernanza](WORKSPACE_GOVERNANCE_V1.md).
2. [Auditoría](WORKSPACE_BASELINE_V1.md), [arquitectura](WORKSPACE_ARCHITECTURE_V1.md), [decisiones](WORKSPACE_ADR_REGISTER_V1.md).
3. [Contratos](WORKSPACE_DATA_CONTRACTS_V1.md), [epistemología](WORKSPACE_EPISTEMOLOGY_V1.md), [seguridad](WORKSPACE_SECURITY_V1.md), [IA](WORKSPACE_AI_POLICY_V1.md).
4. [Diseño](WORKSPACE_UI_DESIGN_V1.md), [migración](WORKSPACE_MIGRATION_V1.md), [pruebas](WORKSPACE_TEST_STRATEGY_V1.md), [roadmap](WORKSPACE_ROADMAP_V1.md).

Precedencia: reglas de seguridad y conservación > contratos aprobados > arquitectura > UI. ADR aceptados anteriores siguen vigentes; estas nuevas decisiones son propuestas. ARCHITECTURE.md conserva texto histórico desactualizado respecto a identidad/persistencia; este expediente documenta el delta sin reescribir otras líneas de trabajo. No se ha comprobado el despliegue real ni ejecutado pruebas en esta fase documental. La aprobación del mantenedor, auditoría de rutas y cierre de gates correspondientes preceden cualquier cambio funcional.

## Ampliación 00A/00C
- [Inventario de persistencia](WORKSPACE_PERSISTENCE_INVENTORY_V1.md): rutas y consumidores observados.
- [Contrato físico](WORKSPACE_PHYSICAL_STORAGE_V1.md): proyecto existente como raíz, ámbito personal fijo.
- [Matriz de autorización](WORKSPACE_RULES_MATRIX_V1.md): protección frente a borrado legado y purga.
- [Guardado y presupuesto](WORKSPACE_SAVE_AND_BUDGET_V1.md): CAS, recuperación, límites y estimaciones.
Estos cuatro documentos concretan el diseño y sustituyen alternativas preliminares en caso de conflicto. Continúan como propuesta sin despliegue. 00A está ampliada, no certificada exhaustiva; 00C tiene propuesta física y gates, todavía requiere aprobación, validación de contratos, plan de purga y revisión de costos.

## Ampliación de especificaciones 00C
- [Editor de bloques](WORKSPACE_EDITOR_CONTRACT_V1.md): esquema, identidad, operaciones atómicas y spike.
- [Navegación y personalización](WORKSPACE_NAVIGATION_V1.md): rutas, árbol, paneles y estado.
- [Recuperación y purga](WORKSPACE_RECOVERY_PURGE_V1.md): opt-in local, borrado controlado, riesgos y gates.
- [Aceptación académica](WORKSPACE_ACADEMIC_ACCEPTANCE_V1.md): historias verificables de uso por fase.
Las decisiones son propuestas, no resultados de implementación. Estas especificaciones refinan los contratos previos; cualquier diferencia se resuelve mediante ADR y aprobación.

## Reutilización transversal
- [Sistema de componentes](WORKSPACE_COMPONENT_SYSTEM_V1.md): inventario de candidatos, contratos, catálogo y tokens.
- [Plan de adopción](WORKSPACE_COMPONENT_ADOPTION_V1.md): 01A como fundación del shell y gates C01–C06. No se inicia código durante 00.

## Principio de sencillez operativa
- [GOV-17: facilidad de navegación, consulta y escritura](WORKSPACE_USABILITY_V1.md). Regla solicitada por el mantenedor; 10 escenarios de aceptación propuestos y gate transversal desde 01A.

## Presentación flexible y estable
- [GOV-18: sistema de superficies](WORKSPACE_PRESENTATION_HOST_V1.md): inline, panel derecho, modal y página completa; controlador compartido, continuidad de borrador y 12 escenarios P01–P12.

## Revisión de cierre y preparación 01A
- [Revisión Fase 00](WORKSPACE_PHASE_00_REVIEW_V1.md): coherencia, evidencia disponible y gates pendientes; no declara cierre.
- [Plan 01A](WORKSPACE_IMPLEMENTATION_01A_V1.md): slices de componentes, superficies y fixture aislado. Pendiente autorización.

## Implementación aislada 01A.1
- [Catálogo operativo compartido](WORKSPACE_SHARED_COMPONENT_CATALOG_V1.md): CORE-01 y CORE-02, código inicial y pruebas unitarias añadidas. Autorización limitada; 00 sigue pendiente de cierre formal.

## Implementación aislada 01A.2
Componentes UI-01/02/03/05 y TOK-01 añadidos; ver catálogo operativo. Sin conexión con pantallas existentes ni Firebase; validación de browser pendiente.

## Implementación aislada 01A.3
Contenedores UI-04/UI-07 y coordinador CORE-03; estilos de superficies opt-in y casos sintéticos. Host de cuatro modos pendiente, validación de navegador pendiente.

## Implementación aislada 01A.4
PresentationHost, OpenModeMenu y política responsive, controlador de solicitudes y tests sintéticos. Consultar catálogo operativo; validación pendiente.

## Laboratorio de componentes 01A.5
[Investigation UI Lab](WORKSPACE_UI_LAB_V1.md): ejecución local, matriz de revisión y prueba sintética. Sin página pública ni conexión a servicios privados; gates pendientes.

## Validación 01A — corte c6ba621
Los registros de deterministic-preflight confirman los 35 casos de workspace aprobados en el commit anterior. Se añade smoke independiente de Chromium/WebKit; resultado pendiente. Ver [evidencia y límites](WORKSPACE_VALIDATION_01A_V1.md). No implica cierre de 01A ni despliegue.

## Workspace Shell — primera composición
[Vista previa local y alcance](WORKSPACE_SHELL_V1.md). Base 01A validada automáticamente; nueva navegación y consulta de solo lectura, sin integración real. Gate propio pendiente.

## Fase 03B — escritura local provisional
[Evaluación y primer adaptador nativo](WORKSPACE_EDITOR_SPIKE_V1.md). ADR 004 pendiente; sin persistencia ni validación nueva.

## Fase 06A — lecturas y bibliografía
[Contrato local de lectura](WORKSPACE_READING_PLAN_V1.md). Inicio aislado después de G5.11 (7/7 jobs); gates formales y producción pendientes.


## Fase 07 — protocolo y plantillas
[Contrato local](WORKSPACE_PROTOCOL_V1.md). Enfoques optativos y formulaciones revisables; pregunta canónica del proyecto, sin duplicación. Validación 06B exitosa (955 pruebas y 7/7 jobs); gates formales pendientes.


## Fase 08 — conceptos y problemas
[Contrato local](WORKSPACE_CONCEPTS_PROBLEMS_V1.md): procedencia explícita, reflexión propia y problemas revisables; integración visual pendiente.


## Fase 09 — posiciones, argumentos y objeciones
[Contrato local](WORKSPACE_ARGUMENTS_V1.md): relaciones explícitas y evidencia, no tripleta obligatoria; integración visual pendiente.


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
