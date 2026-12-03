# Catálogo operativo de componentes compartidos

Fase 01A.1 — implementación inicial aislada autorizada mediante continuación del mantenedor el 2 de diciembre de 2026. No constituye cierre formal de 00 ni autorización para persistencia, conexión a Firebase, cambios de perfil o despliegue.

| ID | Ruta | API / responsabilidad | Consumidores | Evidencia / estado |
|---|---|---|---|---|
| CORE-01 | js/shared/dom/elements.js | createElement(tag, options, doc), safeHttpUrl(value, base): texto literal, lista acotada de tags/atributos, URL HTTP(S), button no-submit por defecto | tests; UI-01–UI-12 previstos | Implementación inicial; tests/workspace-shared-dom.test.mjs |
| CORE-02 | js/shared/lifecycle/scope.js | createScopeLifecycle(): capture, isCurrent, guard, listen, addCleanup, reset, dispose, resourceCount | tests; UI-03/04/07/11 y shell previstos | Implementación inicial; tests/workspace-shared-lifecycle.test.mjs |

CORE-01 no es un sanitizador HTML general. Los Nodes aportados por el llamador deben venir de código confiable, no de un parseo de HTML arbitrario. No admite SVG, imágenes externas, estilos libres ni nuevos atributos de forma automática. Ampliar solo con caso de uso y test. La base de URL debe ser confiable y explícita; no valida reputación ni autorización de destinos.

CORE-02 es por instancia, no singleton. Los consumidores deben liberar observers, timers y suscripciones mediante addCleanup, y usar capture/guard para resultados asíncronos; AbortSignal no cancela automáticamente operaciones que no lo admitan. reset invalida la generación antes de liberar recursos; dispose es terminal e idempotente. Las limpiezas son síncronas, no deben reentrar en reset/dispose; errores se agregan después de intentar todas. resourceCount contabiliza registros propios, no mide memoria global. No incluye datos privados. Tests de EventTarget y doble DOM no sustituyen navegador real.

## Próximos componentes
01A.2: tokens, Button/IconButton, Panel, StateView y Field sobre estos contratos. No crear componentes duplicados. Actualizar este catálogo con consumidores efectivos y resultados reales al cierre de subfase.

## Validación
Pruebas unitarias agregadas en la ruta que npm test descubre. No ejecutadas manualmente al crear este commit; resultados pendientes de verificación. No se ha ejecutado CI integral ni validación en navegador. La revisión de seguridad y auditoría de escritores siguen pendientes para fases de persistencia.

## Avance 01A.2 — primitivas visuales
| ID | Ruta | API | Consumidores actuales |
|---|---|---|---|
| UI-01 | js/shared/ui/button.js | createButton/createIconButton: element/update/destroy, label, variant, busy, disabled, onPress, icon textual | StateView, tests |
| UI-02 | js/shared/ui/panel.js | createSectionHeader/createPanel/createCard, slots DOM confiables, actualización parcial | Panel, tests |
| UI-03 | js/shared/ui/state-view.js | createStateView: loading/empty/error/offline/ready y reintento contextual | tests |
| UI-05 | js/shared/ui/field.js | createField/createSearchField: id estable del consumidor, label, value, error/help, onChange, composición IME | tests |
| TOK-01 | css/shared/tokens.css y components.css | .if-ui-root opt-in; alias de --theme-*, --profile-*, --territory-*, --marginalia-* y --obs-*; fallback aislado | primitivas, fixture futuro |
Los slots son propiedad del llamador, quien libera sus componentes; no se destruyen por reemplazar contenido. update parcial conserva nodo raíz. Los iconos iniciales son glifos textuales, no se introduce paquete SVG. El campo no reescribe valor en updates ajenos ni durante composición. Las acciones asíncronas siguen bajo control de aplicación; busy/disabled no son autorización. Tokens de fallback y contraste requieren validación de navegador en 01A.5. No se carga CSS en páginas existentes. Se añaden seis casos unitarios con doble DOM; no equivalen a prueba de accesibilidad/browser. UI-06 tabs/toolbar se materializarán según consumidores reales, no se marca implementado.

## Avance 01A.3 — contenedores
| ID | Ruta | API / responsabilidad |
|---|---|---|
| UI-04 | js/shared/ui/dialog.js | createDialog/createConfirmDialog, open/close/requestClose/update/destroy; diálogo nativo, confirmación controlada, veto síncrono |
| UI-07 | js/shared/ui/drawer.js | createDrawer: inspector no modal, apertura sin robar foco, cierre contextual |
| UI-07 | js/shared/ui/split-pane.js | createSplitPane, resolveSplitLayout; ancho disponible real, split/stacked/single, ResizeObserver opt-in |
| CORE-03 | js/shared/ui/overlay.js | createOverlayCoordinator(doc), restoreFocus; lease exclusivo y restauración de overflow |
| TOK-02 | css/shared/surfaces.css | estilos aislados, top layer nativo, límites dvh, safe areas y min-inline-size |
Contrato: un coordinador por documento/workspace, todos los overlays deben utilizarlo; no coordina modales legacy externos. El llamador monta dialog bajo .if-ui-root, conserva slots y no invoca showModal/close directamente; si no hay soporte nativo, open devuelve false y host futuro ofrece fallback. Cierre solicitado puede vetarse; confirmación nunca implica éxito. Drawer es no modal en flujo, no sheet: 01A.4 resolverá adaptación a modal/full. SplitPane mide el contenedor y usa stack seguro sin ResizeObserver; no arrastre/redimensionador manual aún. No se garantiza comportamiento de teclado virtual, foco nativo, scroll o geometría antes de browser QA. Ocho casos unitarios sintéticos añadidos; ejecución pendiente.

## Avance 01A.4 — presentación flexible
| ID | Ruta | API / responsabilidad |
|---|---|---|
| UI-11 | js/shared/ui/presentation-host.js | createPresentationHost: open/changeMode/requestClose/measure/mount/destroy; una consulta activa, nodo único, guard de suspensión y recuperación |
| UI-12 | js/shared/ui/open-mode-menu.js | createOpenModeMenu, normalizeModes; selector nativo controlado |
| CORE-04 | js/shared/ui/presentation-policy.js | resolvePresentation; modo solicitado/efectivo, fallback por espacio y capacidades |
| APP-01 | js/workspace/application/presentation-requests.js | createPresentationRequests; carga cancelable, generación vigente y descarte de resultados obsoletos |
| TOK-03 | css/shared/presentation.css | superficies y herramientas opt-in |
El host recibe slots y contenido DOM confiable y separado del documento, no IDs de Firebase. El llamador mantiene propiedad del contenido y libera su instancia cuando corresponde. Una sola consulta activa: abrir otra exige cerrar explícitamente la anterior. La vista full inicial es dentro del shell, sin router/history ni fullscreen API; se añadirá navegación real en 01/02. Fallback side compacto preferentemente full si compatible, manteniendo requestedMode; si el guard veta movimiento se conserva contenido en layout apilado seguro. No se trasladan editores reales hasta spike 03; readOnly o canSuspend explícito requerido. El nodo se mueve sin clonar; valor de textarea sintético no demuestra conservación de IME, historial o selección de editor. El controlador asíncrono invalida resultados tardíos, no autoriza ni persiste. destroy fuerza teardown de contexto; aplicación debe resolver recuperación de borradores antes de teardown normal. Diez casos unitarios nuevos, ejecución pendiente. No se ha validado foco, scroll ni layout real en navegador.

## Avance 01A.5 — consumidor integrado sintético
Investigation UI Lab consume CORE-01/02/03/04, UI-01/02/03/04/05/07/11/12, TOK-01/02/03 y APP-01. Galería local generada por servidor Node en loopback, allowlist y CSP. Ver [UI Lab](WORKSPACE_UI_LAB_V1.md). Prueba HTTP añadida y smoke interactivo de 50 ciclos; resultados todavía no verificados. No migración de consumidores legacy.

## Validación 01A — corte c6ba621
Los registros de deterministic-preflight confirman los 35 casos de workspace aprobados en el commit anterior. Se añade smoke independiente de Chromium/WebKit; resultado pendiente. Ver [evidencia y límites](WORKSPACE_VALIDATION_01A_V1.md). No implica cierre de 01A ni despliegue.

## CORE-05 — observación segura de ancho
js/shared/lifecycle/observe-width.js: observeWidth(element, onWidth, scope), devolución de release o null sin soporte. Consumidores: SplitPane y PresentationHost. Notificaciones coalescentes y mutaciones fuera de la entrega ResizeObserver, cleanup de frame y observer, deduplicación por ancho. Test unitario sintético y gate real Chromium/WebKit. Incorporado como corrección del fallo WebKit observado en 62f5b57; nueva validación pendiente.

## UI-08 — árbol de páginas
js/shared/ui/page-tree.js: createPageTreeView, listas anidadas, selección y expansión por botones, profundidad acotada y cleanup; consumidor pages.js. Breadcrumb inicial de página en consumidor. Pruebas de dominio agregadas; browser pendiente. No dependencias nuevas.
