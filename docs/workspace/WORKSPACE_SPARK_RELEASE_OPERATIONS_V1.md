# Workspace V1 — preparación operativa Spark (sin publicación)

Base funcional exacta: `107eb61cc349a8e148cba9905af48207578b5937`. PR #426 permanece en borrador; esta preparación no autoriza mover refs, merge, CI, despliegue, instalaciones, contratación ni activación de interfaz. Solo Firebase Spark y GitHub Pages. El backend experimental no es dependencia de producción.

## Evidencia reutilizada

998/998 unitarias y 228/229 emulador en 48182315494; la única aserción fallida quedó corregida en 107eb61 y las cinco Spark Session pasaron en 48206030220. Consolidado 1227/1227 casos únicos; no se reetiqueta la ronda histórica fallida. Todos los checks incidentales originales aprobados, incluida Mobile UI. Los cambios de esta preparación (lock, receta de empaquetado y variante de contención) son nuevos y **no ejecutados**; la evidencia funcional no demuestra que el nuevo build o la variante de contención hayan pasado pruebas.

## Lock exacto

Artefacto 16226059637, job 147888255637, run 48182315494. SHA-256 del lock: `ee806cbfe662b8de53db815a12088e0411838c8f73bcc230552b08280d797a07`. Blob Git: `e78e1d3cd2fb3618ae5cd39390888268db1a6d73`. Los bytes coinciden con el archivo auditado. 45 dependencias, cero errores de inventario y cero vulnerabilidades en la auditoría histórica, no garantía actual. No se modifica package.json ni se actualiza versión alguna. El gate histórico NOT_APPROVED no se altera. El esbuild 0.28.2 declara lifecycle script: permanece deshabilitado mediante --ignore-scripts. Pages comprueba SHA-256 y usa npm ci en lugar de resolver nuevamente. No se ha instalado, construido ni ejecutado este comando nuevo. La construcción real y su artefacto requieren la autorización futura de publicación; no repetir suites acumuladas por defecto.

## Política de contención de escrituras

`firestore.spark.containment.rules` deriva de las reglas Spark funcionales; `firebase.spark.containment.json` es configuración separada e inactiva. La variante conserva las reglas de lectura y legacy de Spark y añade una única condición cerrada a writableRoot y sparkActivationFields. Ninguna de las reglas de lanzamiento, firebase.json, firestore.rules ni la bandera WORKSPACE_PROFILE_ENABLED se modifica.

Revisión estática de alcance:
- Raíz personal: creación depende de sparkPersonalActivation -> sparkActivationFields; actualización de árbol depende de rootPageCreation -> treeCreationDelta -> writableRoot.
- Raíz de proyecto: nueva activación depende de sparkProjectActivation -> sparkActivationFields; árbol depende de rootPageCreation -> treeCreationDelta -> writableRoot. projectUpdate legacy no permite cambios a los marcadores Spark; conserva edición académica ordinaria. No bloquear globalmente las escrituras legacy.
- wsPages: creación depende de createFreePage -> treeCreationDelta -> writableRoot; actualización depende directamente de writableRoot.
- wsBlocks: creación/actualización requieren writableRoot; wsRevisions: creación requiere writableRoot. No existen permisos de eliminación directa en estas colecciones. Los permisos genéricos legacy no incluyen estos nombres. Todo permiso no concedido queda denegado.
- Los accesos de lectura siguen sujetos a las mismas condiciones originales de propietario y ciclo de vida. No introducir borrados, fences nuevos, cambios de estado académico ni mutaciones de documentos.

Esta variante es **candidata no compilada ni validada en emulador**. No es un cierre de confidencialidad: ante fuga de datos se requiere negar también las lecturas afectadas, por una política específica aprobada. Las reglas de Firestore no contienen escritores privilegiados que las omiten; revisar IAM. Una publicación de reglas puede tardar en propagarse y no revierte commits previamente aceptados. El flag de la interfaz no es frontera de autorización.

## Procedimiento futuro (NO ejecutar ahora)

1. Confirmar consola, proyecto, base, plan, reglas, cuotas, origen, inventario legacy y responsables. Guardar versión y texto de reglas actualmente publicadas, SHA de reglas candidatas y evidencia, sin exportar contenido personal ni credenciales. Verificar cliente anterior compatible y conservación de datos. No habilitar backups administrados ni PITR facturables.
2. Mantener flag false. Antes de admitir escrituras, revisar y aprobar la variante de contención; si se exige validación de la variante, pedir autorización focalizada separada. El texto preparado no sustituye esa validación. La publicación de reglas, merge y publicación Pages requieren autorización explícita.
3. Para contención de escrituras, usar exclusivamente el archivo de configuración separado, con proyecto verificado: `firebase deploy --only firestore:rules --project investigacion-filosofica --config firebase.spark.containment.json` (comando futuro; requiere CLI ya disponible y credenciales autorizadas). Confirmar texto/release y propagación; retirar entrada del perfil con artefacto compatible. No afirmar cierre hasta verificarlo. No restaurar reglas recursivas legacy, usar estados de proyecto o fences de purga, ni borrar páginas, revisiones o marcadores. Conciliar ACK incierto sin replay automático; no garantizar rescate de borradores sin confirmar.
4. Reapertura solo con aprobación: reglas normales exactas de Spark mediante `firebase deploy --only firestore:rules --project investigacion-filosofica --config firebase.spark.json` y verificación. No ejecutar deploy con firebase.json ordinario: apunta a reglas legacy. Tras la aprobación de lanzamiento, mantener protegida la configuración predeterminada para no reintroducirlas accidentalmente. No modificarla en esta preparación.
5. Pages: merge a main activa despliegue y npm test normal; no eludir gates. Construir con lock fijado y comprobar bundle/CSS y exclusión del servidor, artefacto y release. Mantener flag false hasta que estén aprobadas reglas y publicación; cualquier activación posterior requiere autorización separada.

## Evidencia de consola necesaria (solo lectura)

- Firebase Project settings > General: project ID, aplicaciones web y base objetivo. Ocultar claves, IDs de usuarios, correos y datos personales.
- Plan/Usage and billing: Spark y ausencia de facturación vinculada (si la pantalla no lo muestra, estado de facturación de Google Cloud del proyecto, sin datos de pago).
- Firestore Database: identificador de base, región y modo; pestaña Usage con lecturas, escrituras, eliminaciones y almacenamiento/consumo disponible. No mostrar documentos ni exportar investigaciones.
- Firestore Rules: texto íntegro publicado, fecha/versión del último release. Preferir copiar el texto a un archivo, sin pulsar Publish.
- Authentication > Sign-in method y Settings > Authorized domains: proveedores activos y dominio del sitio Pages; no lista de usuarios ni secretos OAuth.
- Accesos/IAM: roles de cuentas/servicios que pueden escribir Firestore sin Rules, sin claves; confirmar que no hay writers externos sin revisar. Inventario agregado de colecciones legacy, sin IDs ni documentos, si ya existe.
- GitHub Settings > Pages: source GitHub Actions, dominio real, HTTPS, y entorno github-pages si tiene protección. Último deployment exitoso y SHA/artefacto compatible. No cambiar opciones.

## Confirmación de infraestructura existente — 2026-12-08 (hora de México)

El mantenedor confirma el uso previo de Firebase Spark, Firestore, Authentication y GitHub Pages para Investigación Filosófica. Las capturas de la consola aportadas en esta conversación muestran el plan Spark sin costo, el proyecto investigacion-filosofica y Cloud Firestore con base (default). Las dos capturas de reglas cubren las 23 líneas del editor; su contenido visible coincide íntegramente con firestore.rules de main (commit 35a61d16c05d1ec8f2bf4b02814dee16e359ce5a, blob Git 26b8c3fb9fdb5da4ad23fb617d0f1875ee93ee1f). Se confirma la política legacy de dueño autenticado con correo verificado, permisos recursivos sobre sus documentos y denegación por defecto. No se dispone del identificador/fecha del release de reglas ni de una lectura directa por API de Firebase; no afirmar identidad binaria ni configuración IAM/cuotas verificadas. No incorporar capturas con datos personales al repositorio público.

Se reutiliza la infraestructura existente sin migración, contratación, cambio de plan ni reconfiguración. La lista anterior es una referencia de revisión operativa, no una nueva solicitud de siete capturas. La política Spark de lanzamiento permanece sin cambios (blob 249a21b7f7e7922a1a82d092527d06dd856dbe14), validada en emulador; la variante de contención y el nuevo empaquetado con lock no han sido ejecutados. No volver a la regla recursiva legacy tras activar Workspace; conservar reglas protectoras y datos.

El mantenedor autoriza exclusivamente incorporar el commit operativo 19131109b3c06cb2500f46477d663c53f3af7535 y registrar esta confirmación en PR #426 con [skip ci]. Se mantienen WORKSPACE_PROFILE_ENABLED=false y las reglas activas intactas. No autoriza pruebas, instalaciones, CI, merge, despliegue ni ampliación V1. La comprobación de ejecuciones y del HEAD se realiza después del único avance de rama; la autorización productiva sigue separada.

## Dictamen

Preparación de lanzamiento, no GO productivo. Sin pruebas nuevas, instalaciones, CI, cambio de flag, facturación, merge ni despliegue. Las reglas activas y la versión validada del PR se conservan. No extender el alcance de V1.
