# Gobernanza de ingeniería

## Autoridad y proceso
Mantenedor: propietario del repositorio; aprueba alcance, ADR y liberación. Implementador: propone cambios, registra evidencia y riesgos, no se autoaprueba. Revisión técnica/seguridad: independiente cuando sea posible; si no hay revisor disponible, registrar excepción y revisión manual del mantenedor. Investigador: dueño de sus datos, decisiones metodológicas y aceptación de sugerencias.

Un PR maestro draft para la iniciativa, commits por fase y sin cambios ajenos; reconciliar main sin force-push ni pisar otras ramas. Si el tamaño impide revisión, ADR de división en PRs dependientes con rama de integración. No merge ni deploy por defecto. Registrar alcance, base/head SHA, archivos, contratos, tests, limitaciones y rollback de cada fase. Riesgos críticos de privacidad/pérdida bloquean incluso ante petición de acelerar. No reportar checks como verdes sin resultado.

## ADR y control de cambios
Toda nueva dependencia, cambio de almacenamiento, regla de seguridad, formato de exportación o decisión epistemológica requiere ADR con contexto, opciones, decisión, consecuencias, estado y evidencia. Contratos versionados con compatibilidad explícita; cambios destructivos requieren plan de recuperación y aprobación separada. Se mantiene la documentación en Git, no solo chats. Las reglas antiguas aceptadas del research-vault no se revocan por una propuesta.

## Definition of ready / done
Ready: alcance delimitado, dependencias conocidas, fixtures, riesgos, criterios y rollback. Done: pruebas relevantes y revisión, documentación actualizada, no regressions observadas, evidencia reproducible. La Fase 00 solo verifica documentación y diff; no es autorización para activar escrituras ni publicar. Fases de implementación: validar pruebas específicas al cerrar el módulo y suite integral antes de merge; no disparar manualmente suites costosas en cada commit intermedio. CI automática puede ejecutarse sin intervención.

## Seguridad operacional
Nunca secretos, cuentas reales, notas o tesis en Git, logs, fixtures, screenshots públicos o analytics. Licencias de código/dependencias y derechos del contenido se auditan separadamente. Feature flags no son autorización. No permisos compartidos ni publicación en V1. Costos con presupuesto y alertas antes de abrir funcionalidades que multipliquen lecturas/escrituras.

## Regla transversal de reutilización (propuesta GOV-16)
Antes de añadir código repetido consultar el catálogo, reutilizar contrato existente o justificar diferencia. Componentes compartidos se prueban aisladamente y en consumidores; no extraer por coincidencias superficiales ni forzar refactor de legacy. Exigir API, variantes, lifecycle, dependencias, pruebas y evidencia de consumidores. Aplicar C01–C06 de COMPONENT_ADOPTION en revisión.

## GOV-17 — Sencillez operativa
Regla solicitada por el mantenedor: la mesa no debe convertirse en un rompecabezas. Cada fase debe justificar la tarea, acceso principal, retorno, uso móvil, estados y continuidad del borrador. Aplicar U01–U10 de [WORKSPACE_USABILITY_V1.md](WORKSPACE_USABILITY_V1.md) según capacidad disponible. La facilidad no autoriza reducir seguridad, accesibilidad o trazabilidad. Los objetivos concretos de interacción son propuestas pendientes de validación.

## GOV-18 — Apertura flexible y estabilidad
Regla solicitada por el mantenedor: no resolver todo mediante modales. Cada entidad/vista declara modos compatibles, predeterminado y fallback responsive; debe consumir host compartido, preservar identidad y borrador y aislar fallos. Aplicar P01–P12 de [PRESENTATION_HOST](WORKSPACE_PRESENTATION_HOST_V1.md) por fase. No habilitar modos no probados ni comprometer seguridad o GOV-17.

## Revisión de cierre y excepciones
Ver [PHASE_00_REVIEW](WORKSPACE_PHASE_00_REVIEW_V1.md): distinguir aprobación del diseño de pruebas de implementación. Inventario incompleto no se declara terminado. Excepción limitada para 01A aislada exige autorización explícita del mantenedor y no habilita persistencia, publicación ni cambio en perfil.

## Pausa temporal de CI durante el desarrollo — 2026-12-03
Por instrucción expresa del mantenedor, los commits intermedios de feature/research-workspace-v1 / PR #426 incorporarán [skip ci] en el mensaje para omitir los workflows automáticos de push y pull_request. No se deshabilitan workflows globalmente, no se alteran protecciones de rama ni se reducen requisitos de liberación. Los checks omitidos pueden figurar pendientes o no aparecer; no equivalen a aprobación. No iniciar manualmente suites completas ni esperar CI por cada slice. Continuar implementando y añadiendo tests de regresión, con revisión estática y registro de deuda por fase. La pausa no cubre otros eventos (por ejemplo pull_request_target, schedule o workflow_dispatch), ni otros PR.

Mantener PR draft y feature desactivada; sin merge, deploy, datos reales ni activación de escrituras. Al finalizar la implementación o antes de cualquier operación que requiera un gate de seguridad, retirar la marca de pausa del siguiente commit (no reescribir historial) y ejecutar las verificaciones relevantes sobre el SHA candidato. Resolver fallos y volver a ejecutar sin [skip ci] hasta obtener evidencia satisfactoria, incluyendo suites generales, Chromium/WebKit, móvil, emulador y comprobaciones de privacidad/recuperación según alcance. Los gates de seguridad antes de datos reales y liberación siguen siendo obligatorios. No usar el éxito histórico como prueba del nuevo código.
