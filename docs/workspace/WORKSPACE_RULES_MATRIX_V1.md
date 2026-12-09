# Fase 00C — Matriz de autorización y eliminación

Propuesta normativa, no firestore.rules ejecutables. Complementa SECURITY y PHYSICAL_STORAGE. Verificar con Firebase Emulator y dos cuentas; no activar ni desplegar todavía.

## Identidad, reglas exactas y compatibilidad

ownerVerified(uid) = auth presente, auth.uid==uid, token.email_verified==true. Para datos privados, todas las operaciones exigen esta condición. Nada se autoriza por theme, localStorage, feature flag o datos de payload. Las coincidencias múltiples permiten si cualquiera concede; retirar allow recursivo actual antes de confiar en condiciones específicas. Default deny, enumerar rutas conocidas; permitir operaciones necesarias del contrato histórico, no exigir campos nuevos a objetos antiguos.

| Ruta | R/list | C/U | D |
|---|---|---|---|
| users/{uid} | propietario | operaciones de perfil legacy; preservar campo de ciclo de vida de cuenta si se añade | procedimiento cuenta, nunca cascada implícita |
| library, workBibliographies, savedAuthors, authorIdentityDecisions | propietario | contrato legacy por operación; no retrovalidar datos existentes | propietario según contrato; referencias quedan capturadas/no disponibles |
| projects/{pid} | propietario | legacy create/update; workspaceVersion solo transición 0/ausente a 1 mediante activación; proteger campos inmutables, deleting | legado sin marca y deleting; marcado requiere purga autorizada, no cliente directo |
| projects/{pid}/subprojects, works, authors | propietario | P existente y no deleting/purging; acciones compatibles de pickers | detach/delete individual permitido si P activo; barrido legacy si deleting y sin marca |
| projects/{pid}/notes, noteBoards, noteLinks | propietario | P activo, mantener transacciones/contratos V1; test de linkIds y coordenadas | borrar nota/posiciones/enlaces según V1; legacy sweep controlado |
| workspace/settings | propietario | solo campos de preferencias acotados | propietario |
| workspace/personal | propietario | create once, version/ciclo de vida controlado | solo purga autorizada |
| wsPages, wsBlocks (bajo raíz válida) | propietario | schemaVersion, estado, revisiones monotónicas, tamaños/tipos, padres en ámbito y existencia para nuevas refs; parent active para nuevas escrituras | papelera por U; hard delete solo flujo autorizado |
| wsRevisions | propietario | creación append-only para checkpoint permitido, target válido | solo política de purga/retención autorizada |
| futuras ws* no habilitadas / rutas desconocidas / públicas para datos privados | no | no | no |

R de elementos en papelera o proyecto archived sigue disponible para restauración/exportación. P pausado sigue legible; decisión de UX sobre edición deberá ser uniforme, sin cambio de status legacy. Revisión CAS compara expectedRevision en transacción y rules exige incremento unitario; timestamps se comprueban con request.time. No usar reglas para ejecutar HTML ni validación recursiva arbitraria. No almacenar referencias UID ajeno. Límite documentado de llamadas get/exists/getAfter: 10 para solicitudes únicas y 20 para multi-documento (también 10 por operación); diseñar presupuestos medidos, no dar por supuesto caché. Reglas pueden validar pertenencia local pero no una travesía arbitraria del árbol; modelo defensivo y transacciones complementan sin sustituir autorización.

## Eliminación y cliente legado

1. Proyecto sin workspaceVersion: preservar borrado legacy, pero impedir nuevos create/update durante deleting; verificar que nunca se elimina una raíz no marcada con descendientes ws* (no permitir creación de ws* sin marca). El primer cambio deleting=true bloquea activación concurrente.
2. Proyecto con workspaceVersion=1: denegar cualquier transición a deleting=true por cliente legacy (no permitir retirar la marca). El código actual hace await updateDoc antes del barrido; al fallar no debe comenzar a borrar subcolecciones. Perfil compatible debe ofrecer archivar/restaurar y exportar. Eliminar individualmente obras/notas sigue permitido según semántica; no prometer protección contra borrado explícito por propietario.
3. Purga irreversible de proyecto marcado/personal/cuenta: no confiar en un cliente que afirme que vació colecciones. Propuesta: función administrativa autenticada de alcance mínimo, verifica UID y token, reautenticación reciente, confirmación y operación idempotente, coloca estado purging y bloquea todas las escrituras, lista y elimina en lotes paginados todas las colecciones permitidas, incluidas revisiones y enlaces, comprueba vacío, elimina raíz al final; registro operacional mínimo sin texto privado; recuperación de fallo sin reabrir escrituras. No otorgar IAM admin a navegador; las SDK de servidor eluden rules. Diseñar permisos y pruebas separadas, costos y disponibilidad; sin mecanismo de borrado integral aprobado y probado, no publicar beta con persistencia. Si se borra cuenta Auth antes de Firestore se pierde acceso del propietario: ordenar purga y revocación de sesión, con política de retención y respaldo. No afirmar que esta función existe.
4. Papelera: archive de proyecto y trashed de página/bloque son reversibles. Restaurar conservando ID/orden cuando padre existe; si padre trashed, restaurar ancestros o mover a raíz con confirmación. Purga definitiva requiere elección explícita, no automática sin política de retención aprobada.

## Pruebas negativas/positivas

Emulador: propietario A, propietario B, anónimo, no verificado; get/list/create/update/delete por cada ruta, consultas no autorizadas, UID forjado, ruta desconocida, payload extra, versión desconocida, revisión stale, timestamp falso, ref externa, padre ausente, ciclo via UI, borrado durante escritura, activación vs deleting, intento legacy contra proyecto marcado, marker removal, orphan scan tras fallo/reintento, sesión cambiada y listeners. Usar contratos históricos válidos; distinguir test de regla y test de modelo; una regla que permita al dueño escribir un ciclo no debe anunciarse como prueba de aciclicidad global. Medir lecturas auxiliares y latencia con presupuesto. No ejecutar producción para probar.

Referencias oficiales (consultadas 2026-12-02):
- https://firebase.google.com/docs/firestore/security/rules-structure
- https://firebase.google.com/docs/firestore/security/rules-conditions
- https://firebase.google.com/docs/firestore/manage-data/transactions
- https://firebase.google.com/docs/firestore/manage-data/delete-data

## Refinamiento operativo
[RECOVERY_PURGE](WORKSPACE_RECOVERY_PURGE_V1.md) propone función callable con UID derivado del token, job idempotente, lock de purga, autorización e IAM de mínimo alcance, verificación de descendientes y reintento. Estado purging debe ser controlado por servidor y bloquear también escritores legacy. No aceptar path proporcionado por cliente ni desplegar antes de gate.
