# Seguridad y privacidad — diseño y gates

## Frontera de confianza
El navegador no es confiable; Firebase Auth verifica identidad y Firestore Rules autorizan cada acceso. El repositorio público y GitHub Pages no contienen secretos. No cifrado extremo a extremo: Firebase procesa/almacena datos; no prometerlo. Supabase analytics no recibe texto, títulos privados, citas, prompts, IDs privados de entidad ni contenido de exportación. Excluir errores con payload, URLs de contenido y logs de depuración.

## Hallazgo y gate de reglas
El wildcard recursivo de firestore.rules permite escritura al propietario verificado. Las reglas coincidentes se combinan por concesión: una regla específica no revoca un allow amplio. Inventariar todas las rutas heredadas y reemplazar el alcance amplio por reglas explícitas compatibles, con validación mínima de esquema, ownership, scope activo y campos inmutables. Pruebas negativas de escrituras directas con SDK, no solo UI. No desplegar reglas hasta comprobar compatibilidad con clientes existentes y rollback seguro. https://firebase.google.com/docs/firestore/security/rules-structure ; https://firebase.google.com/docs/firestore/security/rules-conditions

## Amenazas y controles
| ID | Amenaza | Control y evidencia |
|---|---|---|
| S01 | Lectura/listado/escritura cruzada | Emulador: A/B verificados, no verificado, anónimo y sesión vencida; rutas, queries y refs forjadas |
| S02 | Payload inválido / XSS | JSON validado, render seguro, protocolos URL permitidos, sanitización de clipboard/export, fixtures adversarios |
| S03 | Borrado concurrente | Marcador deleting, bloquear todos los escritores, barrido paginado reanudable, verificar ausencia de huérfanos |
| S04 | Pérdida/conflicto | Revision CAS, idempotencia, borrador recuperable, guardado confirmado |
| S05 | Cambio de sesión | Cancelar listeners/operaciones pendientes, invalidar callbacks por generación, limpiar UI/memoria/cache privada |
| S06 | Fuga IA/telemetría | Cero envío privado por defecto; pruebas de red y logs con datos sintéticos |
| S07 | Costos/abuso | Límites por entidad/página, paginación, listeners acotados, cuotas y presupuesto definidos antes de beta |
| S08 | Backup/import hostil | Validación completa, límites, IDs remapeados, path traversal y contenido malicioso rechazados; importación no destructiva |
| S09 | Supply chain | lockfile, auditoría de paquetes, licencias, dependencias mínimas y CSP compatible |
| S10 | Acceso a copia local | No caché persistente por defecto; consentimiento, purga, explicación de equipo compartido |

## Ciclo de vida
Papelera lógica primero; purga irreversible explícita, con opción de respaldo. Firestore no elimina subcolecciones al borrar documento padre; usar inventario de dependencias, proceso reintentable y verificación. El proyecto y workspace deben compartir estado de borrado o comprobar ambos en cada escritura; cliente antiguo es riesgo de compatibilidad. Diseñar mecanismo para cuenta eliminada también antes de beta. App Check evaluable como defensa adicional, no sustituto de reglas. No adjuntos hasta política de Storage y derechos. Privacidad pública debe describir retención, borrado, proveedores y alcance real antes de lanzamiento.

## Gates
G-S1 antes de cualquier escritura nueva: matriz completa y emulador con reglas exactas. G-S2 antes de beta: concurrencia, borrado, export/restauración, sesión, XSS y red. G-S3 antes de producción: confirmar configuración desplegada, revisión humana, plan rollback sin reabrir acceso amplio. No certifica seguridad absoluta.

## II.1 — contrato de identidad de servicio (candidato)

El futuro servicio debe recibir credencial Bearer acotada y verificarla mediante Firebase Admin del proyecto fijado, con revocación comprobada (verifyIdToken(token,true)); nunca confiar en UID/claims de un DTO del navegador. trusted-request-identity.js implementa la frontera pura, con verificador inyectado: no verifica firmas por sí mismo ni demuestra IAM, revocación real o autorización del ámbito. Valida identidad física, audiencia/emisor, correo verificado, tiempos, expiración después de la operación asíncrona y ausencia de tenant; devuelve solo UID, marcas de verificación, authTime/expiresAt en ms. La marca revocationChecked depende de que el futuro adaptador cumpla el contrato. No admite credenciales de terceros por diseño; no reutilizar actor de cliente. No registrar credenciales ni errores privados. El actor no concede escritura: cada comando debe comprobar ámbito, fences, CAS y permiso en servicio, con autenticación reciente adicional para purga. Sin endpoint, SDK Admin productivo ni cambio de reglas. Pendiente prueba de integración real y aprobación G-S1/G-S2/G-S3.
