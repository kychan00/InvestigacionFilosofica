# Revisión de cierre de Fase 00 — expediente de decisión

Fecha: 2026-12-02. Baseline main: 35a61d16c05d1ec8f2bf4b02814dee16e359ce5a. Head documental revisado: 6795209ca4c58f18b9524a752dc728ab415573df. PR maestro #426, rama feature/research-workspace-v1. Estado: revisión preparada, cierre formal pendiente de aprobación del mantenedor y de completar inventario estático. No se inicia programación ni se ejecutan validaciones funcionales en esta fase.

## Revisión de coherencia

| Área | Decisión coherente / acción |
|---|---|
| Producto | Mesa privada adicional; perfil, corpus, revistas, autores, cuaderno, Tabloide y Atlas conservados. |
| Dominio | Bloque como unidad informática; problema como unidad epistemológica optativa. Ninguna metodología obligatoria. |
| Persistencia | Proyecto existente como raíz más ámbito personal fijo; contrato físico propuesto sustituye alternativas de scope sombra. |
| Referencias | Nota viva mediante ID; cita histórica mediante captura con fuente, edición, localizador. No duplicar biblioteca. |
| Editor | Una instancia por página activa, persistencia por bloque; motor específico pendiente del spike 03. |
| Componentes | shared neutral, composición sobre primitivas, tokens existentes; no refactor masivo. |
| Interacción | GOV-17 + GOV-18: claridad, acceso directo, inline/side/modal/full según capacidades, fallback responsive y continuidad. |
| Guardado | CAS, ack remoto, conflictos y borrador pendiente; recuperación durable opt-in no prometida hasta comprobarla. |
| Seguridad | Reglas legacy permisivas para descendientes propios; aislamiento de UID no basta para integridad. Reemplazo explícito y pruebas antes de escrituras nuevas. |
| Eliminación | Bloqueo de borrado legado en proyecto marcado, papelera y purga integral; servicio administrativo propuesto, pendiente de costos/IAM/pruebas. |
| Portabilidad | JSON restaurable, referencias y datos históricos; formatos documentales separados del backup. |
| IA | Opcional, trazable, sin red privada por defecto. |

## Registro de evidencia de esta revisión

Se comprobó que main coincide con baseline y que PR sigue abierto como draft. Árbol Git recursivo no truncado: 625 archivos candidatos por extensión JS/MJS/CJS/TS/HTML/rules/YAML fuera de data/vendor/node_modules (65 en js, 99 en src, 120 scripts, 188 tests, 128 .github; restantes en otras rutas). Es un inventario de paths, no una inspección de contenido completa.

Se inspeccionaron 12 archivos dirigidos: .github/workflows/deploy.yml, package.json, firestore.rules, js/user-data.js, js/research-notes-store.js, js/firebase-client.js, js/profile.js, js/account-menu.js, js/auth-page.js, js/public-save-controls.js, js/private-analytics-listener.js y js/thesis-private-analytics.js. Una tentativa de recorrido masivo excedió el límite de llamadas y no produjo un resultado completo; no utilizarla como evidencia de cobertura. Los resultados dirigidos confirman el inventario anterior, no ausencia de escritores adicionales.

- user-data.js: L143–226 perfil/preferencias; L259–420 proyectos/subproyectos/borrado; L508–563 biblioteca/bibliografías; L578–783 asignaciones de obras/autores; L784–861 decisiones de identidad (también writeBatch dinámico L827); L897–941 autores guardados.
- research-notes-store.js: L38–91 CRUD de notas transaccional; L104–115 posición de Tabloide; L126–153 relaciones transaccionales.
- firestore.rules L11–20: wildcard de descendientes del UID verificado; no hay validación de nuevas entidades.
- profile.js importa user-data con versión de URL; account-menu.js importa dinámicamente; auth-page.js importa user-data y Auth. No suponer que todos los clientes usan una única URL de módulo.
- package.json: npm test descubre tests/*.test.mjs. deploy.yml se dispara por push a main o workflow_dispatch y publica Pages; no mezclar esta iniciativa con tareas de corpus. La publicación del prototipo requiere revisión explícita del staging/allowlist y del flag, no asumir que carpeta QA está excluida.
- No se verificaron reglas realmente desplegadas, IAM, plan, cuotas, tráfico, datos privados ni ejecución de CI. No se afirma una auditoría de producción.

## Cierre por gates (no confundir diseño con funcionamiento)

| Gate | Estado | Qué falta |
|---|---|---|
| D0 constitución y alcance | Documentado | Revisión/aceptación del mantenedor |
| D1 inventario de arquitectura | Parcial | Búsqueda reproducible de escritores, scripts de mantenimiento, imports indirectos y rutas; revisar falsos negativos |
| D2 contratos lógicos/físicos | Propuesta revisada | Aceptar esquema y límites iniciales, resolver incoherencias mediante ADR |
| D3 diseño UI y componentes | Propuesta revisada | Aceptar 01A, GOV-17/18 y contratos de superficies |
| D4 seguridad/recuperación | Diseño documentado | Aceptar riesgos y separación de gates; ejecución y verificación antes de escrituras/beta |
| D5 preparación 01A | Lista de trabajo documentada | Autorizar implementación aislada tras cierre documental o excepción explícita de alcance |

No declarar 00 cerrada mientras D1 no se complete y el mantenedor no apruebe. Si se autoriza explícitamente un prototipo aislado de 01A antes de cerrar D1, registrar excepción limitada: sin Firebase, datos reales, rutas de producción, modificaciones de perfil, dependencias nuevas ni despliegue. No equivale a aprobar persistencia ni cerrar 00. No aplicar excepción por iniciativa del implementador.

## Decisiones que no necesitan resolverse con código antes de 01A

El spike 03 determina motor de edición, bundle, IME y transiciones editables; 04 determina contratos ejecutables de rules, CAS, recuperación, presupuestos y pruebas de emulador. Purga, respaldo restaurable, política de retención, IAM y plan/costo deben resolverse antes de activar datos nuevos o beta conforme gates existentes. No introducir backend, activar facturación o cambiar plan sin aprobación. Cualquier requisito técnico no probado permanece pendiente, no se rebaja para cerrar documentación.

Siguiente artefacto: WORKSPACE_IMPLEMENTATION_01A_V1.md. Un único PR, sin merge automático.

## Excepción registrada — 2026-12-02
El mantenedor autorizó continuar con «Vamos» tras proponer explícitamente el inicio aislado 01A.1. Se limita a utilidades compartidas, fixtures sintéticos y tests; sin Firebase, datos reales, rutas de producción, cambios de perfil, nuevas dependencias, reglas, migraciones ni deploy. D1 y aprobación de cierre general permanecen pendientes. No implica aprobación de 01 shell ni de persistencia.

## Continuación aislada 01A.2
El mantenedor solicitó continuar con «Sigamos» tras presentar explícitamente 01A.2. Se conserva el límite: código compartido nuevo, CSS opt-in y fixtures sintéticos; no se conecta a runtime legado, Firebase o producción. No constituye cierre de 00 ni aprobación de shell.

## Continuación aislada 01A.3
Continuación solicitada tras describir 01A.3. Mismo alcance limitado: nuevas utilidades, contenedores, CSS y fixtures, sin datos reales, integración legado, cambios de reglas o despliegue. 00 y autorización de shell pendientes.

## Continuación aislada 01A.4
Continuación solicitada tras describir 01A.4. Host, selector, política y controlador con datos sintéticos; sin conexión a Firebase ni producción, sin cierre de 00 o aprobación de shell.

## Continuación aislada 01A.5
Continuación solicitada tras describir el laboratorio. Se conserva el alcance limitado: fixture sintético local sin ruta de producción, sin dependencias, datos reales, Firebase, cambios de reglas, perfil o despliegue. No cierra 00 ni habilita shell.

## Inicio aislado de 01
El mantenedor pidió «Sigamos» después de proponer explícitamente shell sintético de solo lectura y verificar gate automatizado 01A. Se registra continuación limitada a composición local, sin ruta estática, datos reales, Firebase, escrituras, perfil o despliegue. D1 y cierre formal de 00 pendientes; no autoriza integración real.
