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

## Acta de validación y preparación de publicación — 2026-12-08

Candidato funcional `401a44eacc0f40ad878aad8391f1d2fb39ba6928`, validado con commit de comentario `2df9bfe94779c5f6e6ca40e32b2ae331aa200aee`. Los cinco workflows finalizaron con success, 12/12 jobs. Workspace 997/997 unitarias + 202/202 emulador = 1199/1199; regresión general 2060/2060 (incluye unitarias Workspace, no sumar); UI Lab 77/77 por motor. Rondas: [Workspace](https://github.com/kychan00/InvestigacionFilosofica/actions/runs/48176274868), [Core Health](https://github.com/kychan00/InvestigacionFilosofica/actions/runs/48176294124), [Private Notebook](https://github.com/kychan00/InvestigacionFilosofica/actions/runs/48176294117), [UI Lab](https://github.com/kychan00/InvestigacionFilosofica/actions/runs/48176294178), [Mobile UI](https://github.com/kychan00/InvestigacionFilosofica/actions/runs/48176294184). Cierre de validación automatizada del candidato, no aprobación de producción.

El workflow existente Deploy GitHub Pages (`.github/workflows/deploy.yml`) se prepara para generar el bundle con la receta ya ejercitada en UI Lab, verificar que el artefacto incluye JS/CSS y excluir el servidor Workspace y metadatos de build. No se modifica su disparador (push a main o workflow_dispatch), no se ejecuta ni se publica. Esta preparación de empaquetado no tiene evidencia de ejecución del workflow completo: comprobar el artefacto antes de autorizar publicación. Un merge a main dispararía automáticamente el despliegue existente; no tratarlo como operación sin despliegue.

Dependencias: job 147867013330 completado con éxito; el informe explícito mantiene `NOT_APPROVED`, 45 paquetes, cero errores, revisión del script de instalación de esbuild pendiente. Se conserva `--ignore-scripts`; no se habilita dicho script. Evidencia de lock, revisión y auditoría en artifact 16225935075 (retención 14 días). Antes de publicar, conservar/revisar lock exacto, aprobar política de instalación y resolver revisión del servidor; el éxito del job no equivale a aprobación humana.

## Datos concretos para la autorización de infraestructura

- Proyecto Firebase en `js/firebase-config.js`: `investigacion-filosofica`. Confirmar que coincide con el proyecto objetivo y su base de datos y región reales.
- Sitio: GitHub Pages, mantener el origen HTTPS real del perfil (confirmar dominio en configuración del repositorio). No trasladar el sitio a otro proveedor.
- Servicio Node: candidato para runtime administrado con identidad ambiental en el mismo proyecto (por ejemplo Cloud Run); decisión de proveedor/región aún no autorizada. No provisionar recursos, conceder roles ni crear claves.
- Release ID propuesto: `workspace-v1-401a44e`. SHA-256 de reglas: calcular a partir de los bytes exactos de `server/workspace/firestore-release.rules` y comparar con las reglas realmente publicadas, no inferir a partir del marcador.
- `firebase.json` continúa apuntando a `firestore.rules`. No utilizar el comando habitual de despliegue de reglas para publicar las candidatas sin cambiar explícitamente la configuración de lanzamiento y verificarla.
- Barrera `workspaceServiceControl/release` cerrada hasta confirmar respaldo, IAM, exclusión de escritores, reglas y servicio; flag false y endpoint null. No escribir documentos de producción para preparar el lanzamiento.

Próxima decisión: autorización separada para revisar infraestructura y preparar entorno controlado. Validar identidad real, guardado y recarga, aislamiento, presupuesto, rollback y compatibilidad; después decidir merge/publicación con conocimiento del disparador Pages. Sin ampliación de V1.

## DECISIÓN SUPERSEDENTE — Spark / coste cero obligatorio

Las instrucciones anteriores de Cloud Run y cuenta de servicio quedan canceladas para V1. No aprovisionar, no usar Blaze, no contratar ni vincular facturación. El perfil usa el SDK Web de Firestore con Firebase Auth y reglas explícitas. Las únicas reglas de lanzamiento propuestas son `firestore.spark.rules`, configuración separada `firebase.spark.json`. No activar perfil antes de validar y publicar las reglas exactas con autorización. El backend experimental no es requisito. Se limita V1 a páginas libres, escritura y archivo/restauración de bloques; las operaciones avanzadas quedan fuera. Quotas Spark compartidas: al agotarse se informa de fallo, no se promete disponibilidad ilimitada. Mantener GitHub Pages y su build de Tiptap.
