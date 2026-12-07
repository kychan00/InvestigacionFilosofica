# Fase 12 — Bitácora, tareas y organización

Estado: candidato local, sin activación ni pruebas ejecutadas. A14 y GOV-17. Una consulta mediante PresentationHost desde /readings?organization=1 (incluye 11C y capacidades precedentes). No crea otro editor, calendario, metodología o almacén remoto.

## Contrato
- `createSyntheticResearchOrganization` se limita a uid/proyecto sintéticos, CAS de organización y tarea, revisión monotónica, límites de 500 tareas, 1.000 entradas y 4 MiB. Mutaciones atómicas en memoria y no-op sin revisión. Cierre terminal. Texto intelectual privado, no telemetría, ni IA.
- Reflexión propia explícita, texto literal y fecha civil opcional YYYY-MM-DD validada. Orden de registro, no cronología o fecha inferida. No se deduce avance intelectual de tareas, tiempo o campos llenados.
- Tarea de proyecto distinta del bloque todo del editor. Título, detalle opcional, fecha límite opcional, pendiente/en curso/terminada/archivada; revisión y edición explícitas, archivo reversible. No calendario externo, recordatorio, vencimiento automático, métricas de productividad, ni fecha obligatoria.
- Evento técnico estructurado para creación de tarea o cambio de estado confirmado por el modelo, sin copiar reflexión ni contenido de la tarea, sin actor/timestamp inventado. No registra actividad general, lectura, páginas visitadas ni cambios de otros módulos. El título mostrado en bitácora es vigente y se etiqueta así; no se inventa historial de títulos. Reflexiones de solo adición, sin edición/borrado de entrada en este candidato. Tareas conservan estado actual y transiciones, no historial íntegro de metadatos.
- Validación de secuencia, estados, identidad de tarea, revisión, cadena de transiciones, cobertura y presupuesto. Rechaza alteraciones inválidas sin ejecutar eventos históricos.

## Uso
Acceso único Bitácora y tareas, pestañas, listas paginadas (20), estado vacío, formulario accesible con guardar/cancelar y campos opcionales. El host bloquea cierre/cambio de modo con formulario abierto o IME, conserva editor y selección. Revocación/teardown fuerza retiro de DOM y cierra modelo; sin borrador durable de formularios. Se usa layout/tokens y botones existentes. Calendario no requerido: lista ordenada por fecha si se declara; no fecha calculada. La UI no activa Firebase ni modifica permisos.

## Archivo
El envoltorio project V2 añade organization version 1 cuando se incluye el registro sintético; V1 anterior sigue legible y restaura organización vacía. No cambia workspace V1 de páginas. Captura verifica identidad; decoder valida organización; restore remapea cada taskId en sus eventos y conserva texto, fechas, orden y estado sin replay. Nueva fixture aislada, no escritura en producción. Se muestra recuento en exportación y restauración; el resultado local sigue siendo inspección, no edición de la copia desde UI.

## Validación pendiente
Diez unitarios escritos (estado vacío, separación, fechas, CAS, no-op/archivo, corrupción, límites, cierre, round trip y ámbito), ampliación del smoke A14 con cierre bloqueado durante borrador, ambas clases de evento, matriz de temas/luz/anchos y export/restore. No pruebas/CI ejecutados. No implica aprobación A14/G6, ni disponibilidad real. Siguiente fase 13: auditoría de integración, seguridad y accesibilidad, validación acumulada únicamente autorizada, beta y gates. No merge/deploy.
