# Workspace V1 — candidato de lanzamiento

El PR permanece en borrador. No abrir la admisión ni cambiar la bandera del perfil con este documento. El servicio y la distribución no están desplegados.

## Preparar el candidato

Desde la raíz del repositorio, en una copia limpia del commit validado:

```sh
npm install --prefix scripts/qa/workspace-editor-spike --ignore-scripts --no-package-lock --no-audit --no-fund
node scripts/qa/workspace-editor-spike/build-release.mjs
```

El sitio debe incluir `vendor/workspace/editor-v1.js` y `css/workspace/editor.css` en su artefacto publicado. El bundle no se versiona y no se toma de un CDN. La suite de navegador usa exactamente esa receta. No publicar el directorio del servidor como parte de una distribución de secretos; no contiene secretos versionados.

## Configuración del servicio (solo después de aprobación)

El servicio Node requiere el checkout completo porque comparte los modelos con `js/workspace`. Su paquete aislado está en `server/workspace`. Instalar dependencias, revisar y fijar el lock y el inventario de vulnerabilidades antes de habilitar.

Variables del host: `FIREBASE_PROJECT_ID` (proyecto real verificado), `WORKSPACE_PROFILE_ORIGIN` (origen HTTPS exacto), `WORKSPACE_RELEASE_ID`, `WORKSPACE_RULES_DIGEST` (SHA-256 de las reglas exactas revisadas), `WORKSPACE_ENABLED` (permanece ausente o false), `PORT`. La identidad del runtime debe ser ambiental y exclusiva del servicio. No usar un archivo de clave ni incorporar tokens al sitio. Exponer únicamente la ruta HTTPS /workspace mediante el host elegido y limitar solicitudes en el perímetro. Comando del host, una vez autorizado: `npm --prefix server/workspace start`.

## Condiciones de apertura

1. Validación acumulada sobre el candidato y pruebas bajo `server/workspace/firestore-release.rules`. Revisar compatibilidad de datos/usuarios existentes, no solo fixtures.
2. Revisar IAM, inventario de escritores privilegiados y reglas realmente desplegadas. Impedir escritores independientes sobre raíces, páginas, bloques, recibos y metadatos de activación. La enumeración de metadatos no es transaccional; las reglas service-only y la exclusión de otros escritores son requisitos, no suposiciones.
3. Con la barrera cerrada, obtener respaldo y plan de recuperación, desplegar las reglas exactas aprobadas y servicio, comprobar identidad, permisos, CORS, costes y límites en el entorno objetivo. No restaurar las reglas recursivas antiguas sobre ámbitos activados.
4. Solo con aprobación del operador, registrar en el documento externo a usuarios `workspaceServiceControl/release` los valores de release y digest verificados; su estado debe mantenerse cerrado hasta la prueba controlada. Este documento no prueba por sí mismo la configuración.
5. Configurar el endpoint HTTPS y la bandera en `js/workspace/navigation/profile-entry.js` únicamente tras comprobar el servicio. Probar cuenta autorizada, crear proyecto/página, escribir, guardar, recargar, cerrar sesión y comprobar aislamiento. El rollback consiste primero en cerrar admisión y retirar la entrada, conservando los datos.

No incluir en V1 trabajo adicional de protocolo, exportaciones nuevas, recuperación avanzada ni rediseño de módulos. El editor nativo sigue disponible si falla el bundle. Los borradores no confirmados no sobreviven a una revocación o recarga: se ofrece copia manual y advertencia de salida; no se promete recuperación local automática. El servicio no incorpora purga de páginas de proyectos activados ni lanzamiento de escrituras de otros módulos todavía aislados. Conservar los módulos legacy y no afirmar que todas las funciones experimentales ya están disponibles.
