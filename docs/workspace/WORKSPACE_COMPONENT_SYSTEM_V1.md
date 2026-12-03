# Sistema de componentes reutilizables — V1

Estado: propuesta normativa para Fase 00; todavía sin código funcional. Baseline auditado: 35a61d16c05d1ec8f2bf4b02814dee16e359ce5a. Objetivo: implementar una vez cada comportamiento compartido y componer las funcionalidades, sin reescribir el motor existente ni introducir un framework generalista.

## Principios de reutilización

- Una fuente de verdad por comportamiento, contrato de dominio, estado de sesión y token de diseño. Antes de crear un componente, consultar el catálogo y los módulos existentes.
- Separar apariencia, comportamiento, lógica de dominio y persistencia. Un componente visual no consulta Firestore directamente, no decide permisos y no escribe analítica privada. Recibe datos y callbacks; los casos de uso coordinan repositorios.
- Composición antes que herencia o megacomponentes. Variantes explícitas para diferencias reales; evitar condicionales por pantalla, duplicación por tema y abstracciones anticipadas. Extraer cuando dos usos reales comparten contrato o el comportamiento es transversal (accesibilidad, autorización, guardado, saneamiento).
- JavaScript ES modules y CSS propios. Preferir funciones/fábricas DOM y elementos HTML nativos; no imponer React, Web Components ni otro runtime. Evaluar excepciones mediante ADR.
- Compatibilidad: conservar rutas, selectores, APIs y contratos antiguos; adoptar mediante adaptador, después migrar consumidores individualmente con pruebas. No refactor masivo de perfil, revistas o buscador dentro de este PR.
- No cargar componentes privados, Firebase o editor como dependencia nueva del buscador público. El módulo compartido neutro no importa features privadas ni produce efectos al importarse.

## Evidencia del repositorio

| Código existente | Observación y decisión |
|---|---|
| js/work-save-picker.js y js/author-save-picker.js | 396 y 390 líneas respectivamente; 325 líneas no vacías del primero tienen coincidencia con alguna línea del segundo tras normalizar espacios, mayúsculas y nombres work/author. Métrica heurística, no porcentaje de duplicación semántica. Ambos exponen manager, suscripción, busy, diálogo y openPicker. Candidato a un shell de selector común con adaptadores separados de identidad, guardado y asignación. No unificar identidades de obra y autor. |
| js/research-notes.js L11–25, js/research-notes-board.js L3–5, js/research-notes-atlas.js L3–9 | Fábricas DOM y etiquetas locales repetidas. Reutilizar creación segura de nodos, catálogo de etiquetas V1 y estados; conservar texto literal y contrato histórico. |
| js/research-notes-board.js y js/research-notes-atlas.js | Ambos manejan scope, suscripción, revisión/generación, estados y limpieza. Extraer utilidades de ciclo de vida que no almacenen contenido global; conservar repositorios y modelos separados. |
| js/research-atlas-navigation.js | Ya existe navegación de cámara compartida para renderers canvas. Reutilizar directamente cuando contrato sea compatible; no imponerla al Tabloide DOM/SVG sin adaptador y pruebas de gestos. |
| js/research-notes-archive.js | Filtros y agrupación de notas ya puros; reutilizar en vistas de notas. No duplicar su semántica. |
| js/research-work-bibliography.js y js/research-citations-apa.js | Formato, normalización y formularios bibliográficos existentes. Adaptadores, no otro motor APA. |
| js/theme.js, css/theme.css, js/corpus-appearance-policy.js | Fuente existente de claro/oscuro, evento philosophythemechange y cuatro shell IDs. No crear otro selector ni clave de tema. La política de corpus restringe rutas: reutilizar normalización y fuente de preferencia, no asumir que resolveCorpusShell aplica a mesa.html. |
| css/profile.css (7208 líneas) y css/research-notes.css (642 líneas) | Patrones de tarjetas, paneles, modales, botones y estilos temáticos. Inventariar tokens y geometría; crear componentes nuevos aislados, no reemplazar CSS legacy de una vez. |
| js/firebase-client.js, js/user-data.js, js/research-notes-store.js | Sesión y repositorios existentes; envolver APIs, no iniciar otra app Firebase ni duplicar escrituras. |

Auditoría estática dirigida a estos candidatos; no es análisis exhaustivo de duplicación ni medición de ahorro de código. No se ejecutaron pruebas.

## Estructura propuesta y dirección de dependencias

    js/shared/
      dom/           # factories de elementos seguros, listeners, limpieza
      ui/            # primitivas neutrales, sin dependencia del dominio
      lifecycle/     # scope, abort, stale callback, dispose
      formatting/    # utilidades generales solo si no existen
    css/shared/
      tokens.css     # alias de tokens existentes
      components.css # estilos acotados de primitivas nuevas
    js/workspace/
      components/    # componentes compuestos específicos de investigación
      domain/        # contratos y validadores puros
      application/   # casos de uso y control de estado
      integrations/  # adaptadores a repositorios/formatters existentes
      features/      # composición por módulo, no nueva copia de primitives
    css/workspace/   # layout, ornamentación y variantes por shell

Dependencias: features -> componentes compuestos + aplicación; componentes compuestos -> shared/ui + contratos puros; shared/ui -> shared/dom/lifecycle; aplicación -> dominio + puertos; integraciones implementan puertos mediante APIs actuales. shared no importa workspace, profile, Firebase, IA ni motor. Dominio no importa DOM/CSS/repositorios. Evitar barrels que carguen toda la biblioteca: imports explícitos y lazy para editor/atlas. No reorganizar archivos históricos para cumplir el árbol; es destino de código nuevo.

## Contrato de componentes

Fábrica con root/element, update(nextProps), destroy() idempotente; mount explícito solo donde haga falta. Props documentadas: datos, estado controlado, variantes, callbacks semánticos. No leer IDs privados de DOM global; scope se inyecta desde aplicación. No guardar texto privado en singleton o dataset innecesario. Elementos HTML semánticos, textContent para datos no confiables; enlaces con política de URL. No prop HTML arbitrario. Callbacks no manipulan otras features directamente.

Toda suscripción/listener/observer/timer debe pertenecer a una instancia, con limpieza en destroy o cambio de scope. AbortSignal o función de limpieza; generaciones para resultados asíncronos que no puedan abortarse. Reutilizar la misma instancia al actualizar datos, sin sustituir DOM enfocado ni perder selección/scroll. No registrar escuchas duplicadas. Estado visual (abierto, seleccionado, focus) local si no afecta dominio; estado confirmado, error, pending y permisos recibidos de aplicación. No confundir disabled con autorización.

## Catálogo inicial y orden de entrega

| ID | Componente | Reuso esperado | Fase |
|---|---|---|---|
| UI-01 | Button / IconButton | acciones, variantes, loading, nombre accesible | 01A |
| UI-02 | Panel / SectionHeader / Card | biblioteca, inicio, notas, conceptos | 01A |
| UI-03 | StateView / StatusMessage | carga, vacío, error, retry, offline | 01A |
| UI-04 | Dialog / ConfirmDialog | ediciones, eliminación y recuperación, foco | 01A |
| UI-05 | Field / SearchField | formularios, filtros, validación y errores | 01A |
| UI-06 | Tabs / Toolbar | módulos, filtros y acciones | 01A |
| UI-07 | Drawer / SplitPane | shell responsive e inspector | 01 |
| UI-08 | Tree / Breadcrumb | proyectos y páginas | 02 |
| UI-09 | Menu / CommandMenu | acciones y selector de bloques | 03 |
| UI-10 | SaveStatus / ConflictView | ack remoto y comparación | 04 |
| UI-11 | PresentationHost | contenedores inline/side/modal/full, transición y ciclo de vida | 01A–01 |
| UI-12 | OpenModeMenu | selector de modos compatibles y ampliación/cierre | 01A–01 |
| AC-01 | SourceCard / EntityRefView | fuente existente, edición, procedencia, fallback | 05 |
| AC-02 | NoteCard / CitationCard | cuaderno, página y escritura; distinta vista viva/captura | 05 |
| AC-03 | EntityPicker | elegir obra/autor/nota, adaptadores específicos | 05 |
| AC-04 | CollectionView / FilterBar | biblioteca, lecturas, notas | 06 |
| AC-05 | ProtocolSection / ConceptCard / ArgumentCard | composición con primitivas, no CRUD duplicado | 07–09 |
| AC-06 | RelationBadge / GraphToolbar | Atlas, Tabloide y relaciones; no unificar motores sin prueba | 10 |
| AC-07 | ExportDialog / RevisionList | escritura, backup, recuperación | 11 |

Cada ID es contrato de responsabilidad, no obligación de crear un archivo o clase por elemento. Empezar con la mínima variante usada por dos consumidores; no implementar el catálogo entero antes del shell. Primitivas usadas una vez se justifican por accesibilidad o comportamiento transversal. El shell 01 usa componentes con fixtures/mock de datos y sin persistencia.

## Sistema visual

CSS custom properties semánticas: surface, text, muted, border, accent, focus, danger, spacing, radius, shadow, type-scale y control-height. Alias de --theme-* y --profile-* ya existentes cuando correspondan; mapear cuatro temas una sola vez en raíz de la mesa con data-theme y data-profile-shell. Tokens de cuaderno --note-* continúan en su módulo; adaptador si una vista integrada requiere equivalencia. No copiar cuatro veces reglas de botones/cards; los temas cambian tokens y ornamentación, no comportamiento. Ornamento como capa de decoración no interactiva; no hardcodear color como única señal. CSS aislado mediante prefijos if-ui-/if-ws- y scope explícito, sin reset global ni selector universal fuera del componente. Variantes densidad/estado/tamaño declaradas; probar 320/390/768/1024/1440, teclado y touch, claro/oscuro. Reusar iconos permitidos del proyecto o SVG local con licencia y aria-hidden si decorativo; ningún paquete nuevo sin ADR.

## Control de calidad y adopción

Crear galería de componentes con fixtures sintéticos en ruta de QA excluida de publicación, o página de prueba aislada, no datos de usuarios. Pruebas de contrato, interacción, focus/restauración de foco, disabled, escape, texto no confiable, mount/update/destroy, dos instancias simultáneas, cambio rápido de scope y temas. Tests Node en ruta que npm test ya descubra; browser smoke cuando se cierre fase. La galería no sustituye tests de integración ni seguridad. Probar no regresión de consumidores antes de migrar legacy.

Registro de cada componente: ID, path, API, propietario funcional, variantes, consumidores reales, dependencias, tests, estado proposed/implemented/deprecated y alternativa. Revisar en PR si ya existe equivalente; toda excepción a duplicación se documenta por diferencia de contrato o riesgo de regresión. No usar conteos de líneas eliminadas como única métrica de éxito. Prioridad: evitar duplicación nueva y promover reuso comprobado, no maximizar abstracciones ni reescribir todo.

## Contrato de superficies
UI-11/12 componen Dialog, Panel, SplitPane, Drawer y StateView; el controlador workspace resuelve entidad y estado, shared permanece neutral. Una vista de contenido reutilizada entre modos, sin cuatro formularios ni suscripciones duplicadas. Ver [PRESENTATION_HOST](WORKSPACE_PRESENTATION_HOST_V1.md).
