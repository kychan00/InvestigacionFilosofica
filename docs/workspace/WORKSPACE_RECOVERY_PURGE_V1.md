# Fase 00C — Recuperación durable y purga controlada

Estado: propuesta de seguridad y operaciones, no código, no despliegue, no cambio de plan. Sustituye alternativas preliminares sobre recuperación y detalla ADR 014/015. Firebase actual conserva datos remotos confirmados; el navegador no es respaldo garantizado.

## Recuperación local opcional

Default: memoria, guardado remoto confirmado y export manual de borrador. Proponer para beta modo explícito «Recuperar borradores en este dispositivo», desactivado por defecto, con advertencia en equipo compartido. IndexedDB aislado por origen, no por UID: separar claves lógicamente y verificar sesión antes de leer, pero no afirmar aislamiento criptográfico entre usuarios del mismo navegador ni frente a XSS. GitHub Pages puede compartir origen con otros sitios del mismo dominio; evaluar scripts de mismo origen, CSP y posibilidad de origen dedicado antes de habilitar. La protección de recuperación durable requiere diseño y pruebas; si el riesgo no es aceptable, ofrecer export manual y exigir aprobación explícita de esa limitación antes de beta.

| Elemento | Política inicial propuesta |
|---|---|
| Clave | namespace de app + uid + scope + pageId + blockId + operationId |
| Contenido | payload pendiente validado, expectedRevision, fecha, schemaVersion; no tokens, corpus completo ni notas no editadas |
| Límite | 5 MiB por cuenta/dispositivo, 7 días por borrador; no borrar automáticamente borrador no confirmado sin mostrar opciones al siguiente acceso; expiración implica riesgo comunicado |
| Guardado | al cambiar contenido con debounce local corto y tras fin de composición; no depender de beforeunload |
| Confirmación | purgar solo tras ack remoto y verificación de operationId/revisión correspondiente; conservar si nueva edición llegó durante ack |
| Restauración | reautenticar/verificar UID, validar schema, scope activo y revisar revision; mostrar comparación antes de aplicar si difiere; nunca enviar automáticamente un borrador recuperado |
| Cuenta | cerrar sesión ofrece descargar/conservar en dispositivo de confianza según consentimiento o eliminar; por defecto limpiar memoria y copia local de esa cuenta; no borrar borrador no confirmado sin confirmación explícita salvo revocación de acceso/política comunicada |
| Revocación | desactivar modo permite exportar o borrar; eliminar datos locales de esa cuenta y verificar; no afirmar borrado en otros dispositivos |

La cuota del navegador es compartida y datos pueden ser desalojados; StorageManager.persist es una solicitud, no garantía de recuperación. Capturar fallos/quota exceeded y ofrecer export manual sin declarar «recuperable» si no se confirmó transacción local. No habilitar caché persistente global Firestore. Cifrado con clave del mismo origen no elimina el riesgo de XSS; no anunciar cifrado E2E. Referencias: https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API ; https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria .

## Purga de proyecto protegido y cuenta
Propuesta: Cloud Function callable de alcance limitado, sin servidor permanente del editor; verificar viabilidad de plan/costos y permisos antes de aprobar. Alternativa de operación administrativa manual documentada para beta cerrada solo si garantiza respuesta y derecho de eliminación; no escalar públicamente sin mecanismo integral aprobado. Las funciones callable reciben tokens disponibles; servidor debe validar autorización y usa SDK con permisos IAM, no reglas de cliente. No aceptar path arbitrario. Referencias: https://firebase.google.com/docs/functions/callable ; https://firebase.google.com/docs/firestore/solutions/delete-collections ; https://firebase.google.com/docs/firestore/manage-data/delete-data .

Flujo propuesto:
1. Confirmación explícita de nombre, alcance, irreversibilidad y opción de backup; autenticación reciente (objetivo <=5 min, validar auth_time y revocación). Solicitud con kind project|personal|account, id opaco si proyecto y operationId; UID siempre del token. Validar correo verificado o procedimiento de recuperación de cuenta aprobado.
2. Función deriva ruta a partir de UID y kind; verifica raíz existente, ownership, lifecycle y límites. Crear job idempotente y lock de ámbito con estado purging mediante transacción. Rechazar operaciones paralelas de purga/mutación; revisar compatibilidad de reglas para clientes antiguos antes de habilitar.
3. Deshabilitar escrituras de todos los clientes sobre ámbito; si cuenta, bloqueo global en reglas y revocar sesiones en momento definido sin impedir consulta segura del estado/soporte. No permitir que cliente cambie lock, job o marker. Proteger incluso root y rutas de preferencias durante purga de cuenta.
4. Enumerar subcolecciones reales y permitir solo descendientes de ruta derivada. Detectar colecciones desconocidas y huérfanos; detener y escalar si el inventario no permite verificar alcance; no omitirlos ni recorrer otros usuarios. Eliminar por lotes limitados con cursor reanudable, backoff y presupuesto. Registrar progreso solo con conteos y código de error. Nunca escribir contenido privado en logs.
5. Verificar todas las colecciones vacías, incluidas revisiones, notas y vínculos; comprobar scope protegido antes de borrar raíz. Para cuenta, incluir library, workBibliographies, savedAuthors, authorIdentityDecisions, todos projects, workspace personal/settings y rutas adicionales verificadas; considerar datos de Auth/analítica con política independiente y no prometer borrar datos ajenos o backups sujetos a retención.
6. Borrar raíz al final; si cuenta, eliminar identidad Auth después de verificar eliminación Firestore, con reintento seguro ante fallo. Estado de job en almacén operacional fuera de raíz que se elimina, sin texto privado; acceso solo a propietario/operador autorizado antes de baja, retención propuesta 30 días revisable. Informar resultado comprobado, no éxito al iniciar job.
7. Fallo/interrupción: mantener lock, reintentar con mismo operationId; no desbloquear un proyecto parcialmente purgado. Un operador puede resolver error sin crear ruta de acceso público. Mantener contacto de soporte y procedimiento de solicitud de eliminación.

## Gates y casos adversos
Requerir aprobación de ADR, revisión de IAM mínimo y facturación, ejecución en emulador/proyecto de prueba, pruebas con dos cuentas, path traversal, token obsoleto, repetición, timeout, job duplicado, cliente legado, bloqueo concurrente, raíz inexistente, documentos huérfanos, corte de red, fallo tras borrar Firestore antes de Auth, verificación de logs y rollback. No usar datos reales. La beta persistente queda bloqueada hasta que recuperación y purga estén verificadas o se apruebe explícitamente la alternativa limitada de recuperación (no omitir eliminación integral).

## Preparación 04B.2 — ciclo de vida de ámbito
Ver WORKSPACE_LIFECYCLE_V1.md. Planificadores de estado, lock/job externo, batches <=50 y comprobación de vacío antes de raíz; wsOperations incluido. Tombstone provisional, cuenta global y política de retención pendientes. Sin worker ni ejecución.

## Fence de cuenta 04B.2
Ver WORKSPACE_ACCOUNT_FENCE_V1.md. Plan de inicio y lock global externo, no eliminación real. Se deberá reconciliar trabajos de ámbito bajo el futuro worker de cuenta y retener fence mínimo hasta resolver revocación/epoch/retención. Bloqueo de escrituras candidato, lecturas conservan política previa.

## Worker sintético de cuenta
Ver WORKSPACE_ACCOUNT_PURGE_V1.md. Eliminación planificada por hojas, perfil al final, fence externo y fases purging/dataRemoved/completed. Auth, revocación y limpieza externa requieren evidencia separada, no se ejecutan. No prometer eliminación integral hasta validar proveedores, inventario y retención.
