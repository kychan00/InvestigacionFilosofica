# Plan de adopción y gates — componentes compartidos

Estado: propuesta documental. Complementa COMPONENT_SYSTEM y ROADMAP. Una rama y PR maestro #426; sin migración de legacy en Fase 00.

## 01A — Fundación reutilizable (antes de construir vistas del shell)
Entregable: primitives mínimas realmente usadas por shell/inspector/panel de ejemplo, tokens semánticos, utilidad DOM segura, lifecycle de instancia, catálogo con API y prueba aislada. Implementación en archivos nuevos sin cambios a perfil, motor o Firestore; datos sintéticos. No importar Firebase, Qwen o editor. Usar botón HTML nativo, dialog nativo si cumple pruebas, layout adaptable y fallback claro. No construir una UI genérica que dependa de todos los casos futuros.

Contrato ilustrativo (no código aprobado):
- createButton({label, icon, variant, disabled, busy, onPress}) -> {element, update, destroy}.
- createStateView({state, message, onRetry}) -> mismo ciclo; aria-live según estado, sin anunciar «guardado» sin ack.
- createDialog({title, description, onRequestClose}) -> abrir/cerrar + update/destroy, foco inicial/restaurado, Escape, no cierre silencioso de borrador.
- createScopeLifecycle() -> registrar cleanup, capturar generation, isCurrent, dispose; no almacenar datos del usuario.
- createPanel({title, actions, body}) -> slots DOM, semántica de encabezado, sin llamadas remotas.

## 01 — Shell
Componer navegación, cabecera, panel de proyectos, estados y panel contextual con primitives de 01A. Reutilizar theme actual y resolver identidad con adaptador existente. Feature flag off; solo lectura y mocks hasta gate; una sola suscripción por conjunto visible. No construir copias de perfil actual.

## 02–04 — Composición y editor
Tree/Breadcrumb/Menu y SaveStatus se apoyan en los mismos contratos; modelo puro para árbol/orden/IDs, editor lazy, CAS en repositorio. Guardado y error no se implementan en cada tarjeta. No conectar editor persistente antes de 04/gates de seguridad. En 03 se evalúa motor y tamaño real.

## 05–10 — Componentes académicos
Construir SourceCard, CitationCard, NoteCard y EntityPicker sobre las fuentes existentes. Reutilizar formatApa, bibliographic defaults, selectProjectNotes y stores mediante adaptadores. Un picker recibe búsqueda/selección/guardado como capacidades; obra y autor mantienen sus políticas de identidad y escritura. Antes de mover los pickers legacy, comparar diferencias de comportamiento (auth, selección, estados, acciones, URLs, errores) y tener test de paridad. Si no conviene migrar en este PR, mantenerlos y reutilizar el nuevo contrato solo en mesa; crear ADR de migración independiente. Para Atlas/Tabloide compartir toolbar/gestos matemáticos cuando sean compatibles, no sustituir renderers ni grafos existentes. Un componente de nota en editor es vista/referencia, no nueva nota.

## Gates de revisión de cada componente
| ID | Evidencia |
|---|---|
| C01 | Catálogo consultado, no duplicación sin justificación; al menos consumidores previstos/realmente usados y contrato acotado. |
| C02 | API documentada, variantes y estado controlado; dependencias dirigidas, sin import de Firebase/IA en shared/ui. |
| C03 | Test aislado de mount/update/destroy, dos instancias, listeners/cleanup, callbacks stale, texto no confiable. |
| C04 | Accesibilidad, foco, teclado/touch, contraste y geometría; cuatro temas y claro/oscuro sin CSS duplicado. |
| C05 | Paridad de consumidores migrados y motor público sin dependencia nueva; imports lazy y presupuesto medido. |
| C06 | Persistencia/privacidad intactas, fixtures sintéticos; no claims de seguridad de componente visual. |

Fase 01A es un subpaso de 01, no nueva iniciativa ni PR separado. No exige suite completa tras cada componente: pruebas específicas al cierre de subfase y regresión integral antes de release, conforme gobernanza. La arquitectura no está implementada aún. El mantenedor debe aprobar Fase 00 antes de comenzar 01A; los gates de persistencia y beta siguen vigentes.

## C07 — Claridad de composición
Los componentes compartidos deben simplificar el recorrido, no generar capas visibles innecesarias: navegación estable, nombres coherentes, acción primaria, foco, retorno y opciones secundarias accesibles. Revisar GOV-17 y U01–U10 al componer el shell; no crear una pantalla o modal por cada componente.

## C08 — Estabilidad entre superficies
01A incorpora PresentationHost/OpenModeMenu mínimos con contenido sintético; 01 compone los cuatro modos y fallback. Cada consumidor declara capacidades, no reimplementa contenedores. P01–P12 según fase: identidad, borradores, transición, lifecycle, viewport, foco, errores y paridad; edición real después de gates correspondientes. Ver [PRESENTATION_HOST](WORKSPACE_PRESENTATION_HOST_V1.md).
