# Plan ejecutable de Fase 01A — Componentes y superficies

Estado: plan, no implementación. Prerrequisito: cierre 00 o excepción explícita y limitada documentada en PHASE_00_REVIEW. Usar rama y PR #426. Sin dependencias nuevas, Firebase, Qwen, datos de usuario, cambios de perfil, reglas o despliegue. Todos los ejemplos son fixtures sintéticos. Mantener librería neutra y composición.

## Slices de entrega

| Slice | Archivos propuestos (ajustar según inventario) | Resultado |
|---|---|---|
| 01A.1 | js/shared/dom/, js/shared/lifecycle/ | DOM seguro, listeners/cleanup, generación de scope, cancelación de tareas; dos instancias aisladas. |
| 01A.2 | css/shared/tokens.css, css/shared/components.css, js/shared/ui/ | Button/IconButton, Panel/SectionHeader, StateView, Field mínimos; variantes, semántica nativa, alias de tokens. |
| 01A.3 | js/shared/ui/ | Dialog/ConfirmDialog, Drawer/SplitPane, coordinación de foco/scroll; no overlays apilados. |
| 01A.4 | js/shared/ui/, js/workspace/application/ | PresentationHost y OpenModeMenu, cuatro modalidades sobre contenido sintético, política responsive pura, transición reversible y errores locales. |
| 01A.5 | tests/workspace-*.test.mjs y fixture QA no publicado | Galería con cuatro temas × claro/oscuro, viewport y teclado; evidencia de contratos, composición y cleanup. |
| 01 | js/workspace/, css/workspace/, entrada propuesta mesa.html | Shell de solo lectura con mock, navegación simple, componentes reutilizados; flag apagado y no enlazar al perfil hasta gate. |

No crear todos los componentes del catálogo anticipadamente. Cada slice reutiliza lo anterior y define consumidores; no mover legacy. No usar innerHTML con datos no confiables. Evitar singletons con contenido, callbacks globales y CSS sin scope. No hacer un barrel que arrastre editor o Firebase.

## Contrato de fixture de superficie
Entidad sintética con ID estable, título, texto y revisión mock; adaptador declara modos, vista ligera inline y estado de consulta. El mismo modelo alimenta todos los contenedores, sin guardado remoto. Simular una carga tardía y un fallo de render/import para comprobar recuperación. Al alternar modos, el estado seleccionado debe sobrevivir; abrir otro contenido invalida la respuesta anterior. No simular un guardado real ni prometer persistencia. Un textarea de prueba puede representar estado sucio para comprobar continuidad de transición; no elegir motor de edición ni usarlo como sustituto del spike.

## Galería y escenarios

- Inicio sintético: proyecto reciente, acceso a consultar y escribir, panel colapsable. Sin formulario obligatorio ni métricas inventadas.
- Tarjeta y referencia de ejemplo: clic normal, menú Abrir en…, inline, side, modal, full, cerrar/volver. Mostrar modo solicitado/efectivo en QA, no como jerga visible al usuario.
- Probar 320, 390, 768, 1024 y 1440 px, orientación, temas, teclado, foco, scroll y zoom. Panel lateral solo si caben mínimos; fallback contextual reversible. Verificar que dialog no deje fondo bloqueado tras fallo.
- Montar/actualizar/destruir dos instancias y alternar repetidamente; registrar conteos de recursos en instrumentación sintética. No declarar leak inexistente solo por pasar un smoke.
- No abrir páginas QA públicas ni incorporar ejemplos a corpus. Antes de añadir fixture comprobar workflow de staging/allowlist; si no está clara exclusión, mantenerlo en test harness local. No ejecutar deploy.

## Criterios de salida

01A: contratos C01–C08 y P01–P12 aplicables a mock, DOM seguro, foco y responsive; al menos un consumidor de cada primitive, prueba de dos instancias, aislamiento de fallo y catálogo actualizado. 01: U01 y U06–U10 aplicables a shell, sin prometer funciones que aún no existen. Registrar resultados reales y limitaciones, pruebas específicas al cerrar subfase; no lanzar suites costosas manualmente en cada commit intermedio. Las pruebas de persistencia/edición real corresponden a 03/04; no aprobar por anticipado.

## Rollback y control

Todo código nuevo separado, flag apagado, sin cambio de rutas anteriores. Si un slice rompe compilación o pruebas, corregir antes de ampliar alcance; revertir commit de slice cuando proceda sin borrar trabajo de otras ramas. No force-push. No merge hasta autorización y gates de release. Actualizar registro de componentes con path/API/consumidores/evidencia y actualizar roadmap por entregable, no por porcentaje subjetivo.

## Avance 01A.1
Implementación inicial de CORE-01/CORE-02 bajo js/shared y pruebas unitarias en tests/workspace-shared-*.test.mjs. Ver [catálogo](WORKSPACE_SHARED_COMPONENT_CATALOG_V1.md). Validación pendiente; 01A.2–01A.5 no iniciadas. La excepción registrada no modifica gates de cierre ni seguridad.

## Avance 01A.2
Primitivas Button/IconButton, Panel/Card/SectionHeader, StateView, Field/SearchField y tokens opt-in implementados sobre CORE-01/02. Pruebas unitarias añadidas, ejecución pendiente; 01A.3 contenedores es siguiente. Sin integración con shell ni persistencia.

## Avance 01A.3
Dialog/ConfirmDialog, Drawer, SplitPane y coordinador de overlays/foco añadidos sobre primitivas previas; CSS aislado y casos unitarios. Sin host de presentación todavía. Ejecución pendiente, 01A.4 siguiente.

## Avance 01A.4
Host de cuatro modos, selector nativo, política responsive y controlador de solicitudes añadidos sobre 01A.1–01A.3. Diez casos sintéticos pendientes de ejecución; 01A.5 galería y validación específica sigue pendiente. Sin router, persistencia ni editor real.

## Avance 01A.5
Galería local y prueba de servidor incorporadas; no HTML estático publicado. Las cinco entregas tienen código inicial. Cierre de 01A condicionado a ejecución de pruebas específicas y navegador, corrección de fallos y revisión de gates. Ver [UI Lab](WORKSPACE_UI_LAB_V1.md).

## Validación 01A — corte c6ba621
Los registros de deterministic-preflight confirman los 35 casos de workspace aprobados en el commit anterior. Se añade smoke independiente de Chromium/WebKit; resultado pendiente. Ver [evidencia y límites](WORKSPACE_VALIDATION_01A_V1.md). No implica cierre de 01A ni despliegue.
