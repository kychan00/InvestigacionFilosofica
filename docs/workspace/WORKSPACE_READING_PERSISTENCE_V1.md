# 06B — Diseño de persistencia autorizada de lecturas (propuesta V1)

Estado: contrato para revisión, sin implementación Firebase ni cambios en reglas. Precedencia: WORKSPACE_PHYSICAL_STORAGE_V1.md y WORKSPACE_RULES_MATRIX_V1.md. G5.11 es última validación ejecutada; 06A aún requiere validación acumulada.

## Decisión de almacenamiento

Usar la asignación existente users/{uid}/projects/{projectId}/works/{workId}; reservar un campo top-level `wsReading` (no modificar todavía documentos reales). No duplicar obras, notas, fichas, datos bibliográficos ni crear colección de seguimiento separada. Esto evita huérfanos al detachWorkFromProject y en deleteProject, que ya barre works. Ficha privada permanece en users/{uid}/workBibliographies/{workId}; capturas V2 permanecen inmutables. Exportación no requiere escritura.

Propuesta estricta de mapa wsReading: schemaVersion:1, assignmentEpoch: identificador opaco de encarnación generado en transacción de inicialización, revision: entero seguro >=1, state: exactamente role/status/currentPage/totalPages de validateReadingState, updatedAt: timestamp servidor. La ausencia significa estado no inicializado, no un registro inventado. Una escritura explícita de estado vacío inicial puede ser no-op sin crear mapa. El porcentaje siempre se deriva, nunca se almacena. Una revisión desconocida o mapa incompatible es solo lectura con diagnóstico, no se normaliza destructivamente.

## Protocolo de escritura

UID sale del lease de propietario verificado; refs son workProject tipadas y mismo proyecto. Lectura del servidor, no cache, comprobar proyecto existente y activo (!deleting, !purging, no archivado según contrato físico), asignación existente y versión conocida. Para edición, enviar precondición epoch/revision y estado exacto; transacción lee raíz, asignación y comprueba precondición. Inicialización contra ausencia es un caso especial: debe establecer la identidad de encarnación antes de habilitar ediciones; NO confiar en ausencia/revision 0 ni en addedAt (attachWorkToProject sobrescribe addedAt con merge). Una asignación eliminada y recreada con mismo ID nunca acepta operaciones antiguas. Inicialización y re-asignación necesitan un fence de encarnación estable durante la vida de cada documento; todavía no se elige cómo migrar asignaciones legadas sin ese fence. No permitir escritura parcial ni reintento automático tras conflicto/ACK desconocido. No-op conserva revisión. Cambios ajenos de catálogo o presentación no alteran wsReading; edición de seguimiento solo modifica wsReading. Transacción devuelve snapshot confirmado; si se desconoce resultado, relectura de servidor y decisión explícita, no reenvío ciego. No usar almacenamiento local de seguimiento sin consentimiento y diseño de recuperación propio.

## Bloqueos antes de integrar

firestore.rules actual permite read/write recursivo al propietario verificado. Una regla específica adicional no limita ese allow (OR); debe reemplazarse la concesión amplia por reglas explícitas, conservando todos los caminos legítimos y probando denegaciones. Diseñar reglas de campo diff para proteger wsReading, validar estado/epoch/revisión, impedir reinicialización arbitraria y escrituras durante borrado/purga; coordinar con activación/purga de Workspace. No confiar solo en transacción JS. Auditar attachWorkToProject (setDoc merge y updateDoc raíz independientes), detachWorkFromProject y deleteProject (marca deleting, barrido de works) frente a clientes antiguos, borrado/recreación y carreras. Verificar backup/import/restore: campos desconocidos, exportación legada, no revivir epoch, migración sin pérdida. No desplegar una regla parcial ni activar workspaceVersion. La lectura autorizada tendrá que traer fichas privadas solo por asignaciones del proyecto con límites, revocación y generación; no transferir snapshot sintético al puerto real.

## Cortes y criterios

06B.1 contrato puro de estado persistido, precondiciones, simulación CAS y encarnación; 06B.2 inventario de escritores, reglas y emulador (sin producción); 06B.3 adaptación de lectura autorizada y reconciliación; 06B.4 escritura explícita bajo lease con pruebas de conflicto, desconexión, revocación, recreación y compatibilidad. Mantener UI sintética hasta aprobación de gates. Pruebas negativas: usuario distinto/no verificado, proyecto inexistente/deleting/purging, otra asignación, epoch/revisión obsoleta, campo no permitido, versión futura, legacy writer, borrado y re-asignación. Validación posterior explícita, nunca merge/despliegue automático.

## 06B.1 — contrato puro y simulación CAS

Refinamiento de la propuesta: ausencia de wsReading = unenrolled, no revisión cero editable. Inscripción explícita crea estado vacío, schemaVersion 1, epoch y revisión 1; no admite borrador y exige nueva lectura antes de editar. Repetir inscripción no modifica un registro existente. Esto reemplaza la propuesta anterior de no crear mapa ante estado vacío: no-op de edición se aplica únicamente después de inscripción. Timestamp se representa en frontera pura por {seconds,nanoseconds} (rango Firestore), adaptador futuro traduce Timestamp de SDK; nunca campo de operación de cliente. Versiones futuras, null o campos desconocidos bloquean escritura. Edición exige workProject ref, epoch y revisión exactos; incluso no-op stale es conflicto. Simulador local con dos leases, revocación, estados de proyecto, detach/attach, epoch monotónico no reutilizado dentro de instancia y reloj inyectado; no es autorización real ni puerto Firebase. Proyecto archivado legible, no editable. Doce regresiones escritas y diferidas. La generación de epoch en producción sigue pendiente: inscripción separada evita aplicar borrador viejo a asignación sin identidad, pero reglas no pueden demostrar unicidad global de una identidad tras borrado; se requiere diseño confiable de generación, preservación en escritores y restore sin reutilización. No inferir de addedAt. Siguiente 06B.2a inventario de todos los escritores y candidato de compatibilidad, antes de reglas/emulador. No CI, merge ni deploy.

## 06B.2a — auditoría de compatibilidad

Ver [inventario y propuesta](WORKSPACE_READING_LEGACY_COMPAT_V1.md): match genérico works también permite bypass en candidata 04B; separar rutas, preservar mapas incluso futuros en escrituras legacy y negar inscripción cliente inicialmente. Frontera de inscripción confiable propuesta, no aprobada; revisión fresh antes de editar, restore no reutiliza epoch. Próximo 06B.2b reglas candidatas y negativas, sin activar CAS remoto.

## 06B.2c — inscripción y retirada protegida

Ver [contrato candidato](WORKSPACE_READING_ENROLLMENT_V1.md): plan puro con identidad de activación, fences, alta vacía y timestamp anidado, detach CAS de asignación inscrita. Restore y migración legacy siguen bloqueos; no endpoint ni permiso nuevo. Trece unitarios diferidos.


## 06B.4a — escritura candidata

Ver [WORKSPACE_AUTHORIZED_READING_WRITE_V1.md](WORKSPACE_AUTHORIZED_READING_WRITE_V1.md). El plan confiable de actualización reutiliza CAS y contexto transaccional de inscripción, y la intención de edición se liga a la generación de consulta existente. No se habilita ninguna escritura remota ni se aprueba restauración/compatibilidad legacy.
