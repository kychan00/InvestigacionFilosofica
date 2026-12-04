# Fase 00C — Guardado, recuperación y presupuesto

Contrato de diseño, cifras objetivo por validar. No se ha medido rendimiento ni consultado facturación privada.

## Máquina de estados

clean -> dirty -> saving -> confirmed; dirty/saving -> offline/error/conflict; retry solo tras comprobar scope y expectedRevision. confirmed significa commit remoto confirmado, no listener local pendiente. Identificar cada sesión de edición con uid+scope+page+generation, cancelar listeners al cambiar y descartar callbacks stale. Borrador en memoria separado de snapshot confirmado; toda edición conserva último estado pendiente hasta ack o descarte explícito. No confiar en beforeunload como garantía.

## Unidad de escritura y concurrencia

Debounce de 1000–1500 ms tras inactividad, máximo objetivo de 10 s de edición sostenida para flush de bloque activo; flush explícito al salir si conectado. No escribir por tecla, no reescribir documento completo. No reintentar en bucle. Un bloque por operación CAS: {operationId, expectedRevision, blockId, patch}. Transacción lee raíz activa y bloque, valida revisión y escribe con revision+1, lastOperationId y serverTimestamp; si operationId ya es último y payload coincide, reconocer reintento. Si ya se confirmó otra revisión no aplicar operación antigua: recuperar estado y ofrecer comparación. No asumir idempotencia eterna por lastOperationId; conflicto conserva borrador. Estructura/movimiento de páginas y reordenamiento usa structureRevision del contenedor, padres consultados y segmento acotado. No declarar página completa guardada si solo algunos bloques se confirmaron.

Checkpoint versionado: guardar antes de cambios destructivos, restauración y snapshots explícitos del usuario; autosave ordinario no crea revisión de cada pulsación. Definir cadencia/retención de checkpoints antes de beta (propuesta: 20 últimos automáticos por entidad, versiones nombradas preservadas; purga de historial por mecanismo aprobado y política comunicada). Restaurar genera revisión nueva, no elimina la anterior. Revisión de página puede necesitar manifest de bloques: no prometer historial completo si solo se implementan checkpoints de bloque; validar snapshot consistente antes de ofrecer restore de página.

## Recuperación

Firestore transacciones web fallan offline. No activar persistentLocalCache por defecto: cuenta en navegador compartido y cambios de sesión son riesgo. V1: edición en memoria mientras la pestaña vive, indicador sin conexión, reintento con CAS al volver, exportación manual de borrador JSON/MD con aviso de confidencialidad, confirmación antes de navegar/cerrar sesión con cambios. No prometer recuperar pestaña cerrada, recarga o crash. Para ofrecer recuperación durable antes de beta, evaluar almacenamiento local opt-in por UID con política de purga, expiración y amenaza de mismo origen; no cifrado E2E implícito. Mantener sesión privada anterior funcional con flag apagado. Exportación restaurable debe incluir contenido confirmado y señalar borradores pendientes por separado; importar a ámbito nuevo tras validar.

## Presupuesto provisional por sesión activa

Cálculo ilustrativo, sin medir; considerar documentos devueltos, listeners reconectados, lecturas de reglas, índices, reintentos, otras funciones de la app, almacenamiento y borrados.

Escenario base: 3 páginas por sesión × (60 bloques + 1 página) = 183 lecturas iniciales; árbol paginado 50; otras consultas/actualizaciones 67; subtotal 300 lecturas. 40 guardados por sesión × 2 lecturas transaccionales + hasta 2 auxiliares no cacheadas = 160 lecturas adicionales; 40 escrituras + 10 operaciones estructurales/checkpoints = 50 escrituras. Objetivo aproximado por sesión 460 lecturas y 50 escrituras, sin contar tráfico legacy o reconexión. A 100 sesiones/día: 46,000 lecturas y 5,000 escrituras. A 500: 230,000 y 25,000. No extrapolar a factura sin edición, región, plan y tráfico reales. Firestore Standard documenta cuota gratuita de 50k lecturas, 20k escrituras y 20k borrados diarios para base elegible; es compartida, no un presupuesto exclusivo de mesa. Precios y cuotas: https://firebase.google.com/docs/firestore/pricing y https://firebase.google.com/docs/firestore/quotas . La cuota gratuita no es una garantía de costo cero.

Metas técnicas propuestas: inicio del shell sin cargar editor/modelo IA; bundle nuevo del shell <=100 KiB comprimido, editor lazy <=300 KiB comprimido (spike, revisar si accesibilidad lo exige); p95 confirmación de guardado <=2 s después de enviar en red de prueba estable, sin contar debounce; p95 arranque interactivo <=2 s en perfil de prueba definido y comparar con baseline, no regresión pública material; como máximo una suscripción por colección visible activa, paginar y cancelar en cambio; no indexar textos largos innecesarios. Telemetría sintética sin contenido privado. Establecer alertas de presupuesto y revisar cuota/costo real antes de beta; presupuesto no corta consumo automáticamente. No inventar precio regional ni activar facturación.

## Gates

MVP de escritura: probar ack remoto, offline, reconnect, dos pestañas, conflictos, retry ambiguo, export de pendientes, límite de tamaños, memoria y cambio de sesión. Beta: recuperación durable o alternativa de recuperación explícitamente aprobada, backup round-trip, borrado integral y política de retención, presupuesto medido y aceptado. No medir ni ejecutar suites durante fase documental.

## Refinamiento de recuperación durable
[RECOVERY_PURGE](WORKSPACE_RECOVERY_PURGE_V1.md) concreta opt-in IndexedDB, riesgos del mismo origen, ack, restauración y límites propuestos. No activar hasta pruebas y revisión; no prometer garantía ante eviction/crash. La estimación previa se mantiene ilustrativa; medir consultas paginadas completas y mutaciones estructurales en 03/04.

## Implementación sintética 04A.2
Controlador page-bound con ventana 1250 ms/10 s, una solicitud en vuelo y reintento explícito. Estado reviewed tras comparación y conservación de borrador: aplicar explícitamente. Ver WORKSPACE_PHASE_04_PREPARATION_V1.md. No implica confirmación Firestore ni recuperación tras recarga; sin medición.
