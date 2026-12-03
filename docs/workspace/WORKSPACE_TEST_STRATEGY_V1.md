# Estrategia de validación

No se han corrido suites en Fase 00. Verificar documentación y diff exclusivamente. Los checks automáticos del repositorio pueden iniciarse al abrir PR, no se consideran aprobados sin evidencia.

| Gate | Casos y evidencia requerida |
|---|---|
| G0 diseño | Baseline SHA, contratos aprobados, ADR pendientes registrados, alcance sin código, riesgos y owners |
| G1 shell | Auth no bloqueante, sesión sin verificar, watchdog/errores, flag apagado, rutas anteriores |
| G2 modelo | Tests unitarios: tipos, límites, IDs, ciclos, orden, refs rotas, versiones, serialización |
| G3 editor | Clipboard/XSS, IME, teclado, undo, drag alternativo, Safari/iPad, round-trip, tamaño/licencias |
| G4 persistencia | Firebase Emulator: dos cuentas, no verificado/visitante, lecturas/listas/writes directos; CAS, race, retries, cambios de sesión, deleting y huérfanos |
| G5 integración | Nota V1 intacta, cita literal y edición, fuente retirada, bibliografía, tableros, temas, Atlas, sin duplicaciones |
| G6 portabilidad | Backup completo/import a nuevo scope, rechazo corrupto/malicioso, rollback, relaciones y orden |
| G7 release | Suite npm test, emulador, browser mobile regression, lint/diff, build Pages, checks obligatorios, revisión de seguridad y manual |

Matriz visual: 320, 390, 768, 1024, 1440; cuatro temas × claro/oscuro; teclado, touch, Safari iOS/iPad y Chromium; declarar cobertura real y emulada. Probar fallos de red, límites y cambios de proyecto rápidos. Usar dos cuentas sintéticas y no conectar emulador a prod. Presupuesto de latencia/costo/bundle definido tras baseline, no presentar objetivos como mediciones. Aceptación: cero fallos críticos observados, cero accesos cruzados en casos evaluados, cero pérdida en round-trip, sin regresión en suites existentes. Los resultados son limitados a escenarios ejecutados.

## Gate 01A y contratos de componentes
Pruebas C01–C06 de [COMPONENT_ADOPTION](WORKSPACE_COMPONENT_ADOPTION_V1.md): dos instancias, update/destroy, cleanup, focus, teclado, datos adversarios, temas y geometría, dependencia neutral, paridad de consumidores migrados. Galería sintética no publicada; usar discovery real de npm test. No se han ejecutado suites en 00.

## Estabilidad de superficies P01–P12 / C08
Ver [PRESENTATION_HOST](WORKSPACE_PRESENTATION_HOST_V1.md): probar cambio de modo, repeticiones (50 ciclos objetivo), listeners/cleanup, no pérdida de borrador ni selección, fallos inyectados, transiciones rápidas, viewport/rotación/teclado iOS, focus/scroll, temas, sesión y flag apagado. Registrar evidencia real por fase, no certificar ausencia de fallos.

## Plan de ejecución 01A
Ver [IMPLEMENTATION_01A](WORKSPACE_IMPLEMENTATION_01A_V1.md): pruebas específicas por slice/subfase, fixtures aislados y no publicados, evidencia de superficies responsive, lifecycle y errores. No se ejecutaron suites en 00. Verificar exclusión del fixture en staging antes de cualquier publicación.

## Cadencia temporal de ejecución
Aplicar la pausa de CI documentada en WORKSPACE_GOVERNANCE_V1.md, sección «Pausa temporal de CI durante el desarrollo». Acumular casos de prueba durante implementación; marcar ejecución pendiente y revisar estáticamente los cambios. Antes de habilitar datos reales y al cierre integral, ejecutar gates requeridos sobre el candidato sin [skip ci], reparar y repetir hasta verificar. La pausa no modifica los criterios G0–G7 ni las exigencias de seguridad.
