# Inventario y auditoría preliminar (00A)

Baseline: `35a61d16c05d1ec8f2bf4b02814dee16e359ce5a`. Inspección estática de archivos del repositorio, no de cuentas ni datos reales.

| Componente observado | Evidencia | Reutilización |
|---|---|---|
| Perfil y sesión | ../../perfil.html, ../../js/profile.js, ../../js/firebase-client.js | Sesión, bootstrap y tema |
| Proyectos/subproyectos | ../../js/user-data.js, createProject/updateProject/deleteProject | IDs, campos y asignaciones existentes |
| Biblioteca, autores, bibliografía | user-data.js, research-work-bibliography.js, work-save-identity.js | Una fuente de verdad por entidad |
| Cuaderno V1 | research-notes-model.js, research-notes-store.js, research-notes.js | Mantener contrato y operaciones |
| Citas APA y export | research-citations-apa.js, research-notes-export.js | Reusar y extender por adaptador |
| Tabloide/Atlas privado | research-notes-board*, research-notes-atlas* | Vistas existentes, sin duplicar posiciones o relaciones |
| Atlas público | research-atlas.html y js/research-atlas* | Separado del grafo privado |
| Datos privados | firestore.rules, docs/FIREBASE_SETUP.md | Firebase Auth y Firestore; SDK web 13.3.0 observado en user-data.js |
| Analítica | supabase/migrations | No almacenar contenido intelectual privado |
| Tests | package.json, tests/research-notes*.test.mjs, tests/firebase-private-research.test.mjs, .github/workflows/private-notebook-emulator.yml | Extender, no reemplazar |
| Epistemología | research-vault/12-Decisions/ADR-001..005 | Decisiones aceptadas previas |

## Hallazgos con impacto
- user-data.js L259–319: proyecto ya tiene researchQuestion, title, description, area, keywords, color, accentColor, status, timestamps. No crear un segundo campo de pregunta independiente; enlazar o migrar explícitamente.
- user-data.js L320–343: borrado marca deleting y recorre subprojects, works, authors y NOTE_COLLECTIONS. No limpia futuras colecciones; barrido no atómico y exige coordinación entre clientes. Bloqueante de persistencia nueva.
- user-data.js incluye bibliografías por obra, decisiones de identidad y autores por proyecto; inventariar todas sus rutas exactas, escritores, lectores y consumidores antes de sustituir el wildcard.
- research-notes-model.js: schemaVersion 1, tipos reflection/idea/quote/contradiction/question/connection; NOTE_COLLECTIONS notes/noteLinks/noteBoards; localizadores page/paragraph/section/other. No reinterpretar los valores históricos.
- research-notes-store.js: transacciones comprueban propietario, proyecto y nota/lectura; creación exige lectura asignada. Una nota libre nueva no debe falsificar una obra.
- firestore.rules: propietario verificado puede escribir cualquier descendiente; la regla recursiva puede conceder operaciones aunque otra regla las deniegue. No basta añadir una regla restrictiva.
- ARCHITECTURE.md describe un estado anterior sin perfiles privados; documentar actualización coordinada.
- docs/PRIVATE_RESEARCH_NOTEBOOK_V1.md documenta exportaciones MD/XLSX/TXT que no son backup restaurable de todas las relaciones.
- package.json ejecuta tests/*.test.mjs: si se crea tests/workspace, ampliar descubrimiento o conservar tests en raíz. No prometer cobertura que CI no ejecute.

## Pendientes antes de habilitar escrituras
Inventario completo de rutas/lectores/escritores (incluidos todos los clientes históricos), mapa de workflows y límites de Firebase, medición de baseline navegador, dependencias/licencias, estado de rules realmente desplegadas y comportamiento con dos cuentas de prueba. No leer datos privados reales para este inventario; usar fixtures/emulador. Verificar cambios concurrentes de main antes de cada fase. 00A es preliminar, no auditoría cerrada.
