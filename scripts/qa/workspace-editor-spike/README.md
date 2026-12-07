# Spike de editor — aislado, no ejecutado
Candidatos fijados para comparación (no afirmación de últimas versiones): Tiptap Core/PM 3.33.1, ProseMirror model 1.25.12/state 1.4.4/view 1.42.9, esbuild 0.28.2. MIT declarado por los paquetes principales; licencia y resolución transitivas pendientes de evidencia del lock. No se cambia package.json raíz ni workflows, ni se incluye en allowlist del lab. Sin CDN, React, servicios comerciales, datos privados o persistencia.
Cuando se autoricen las validaciones:
1. Desde este directorio: npm install --package-lock-only --ignore-scripts. Revisar lock, integridades, versiones duplicadas y licencias; incorporar lock en la rama solo tras revisión. No ejecutar instalaciones desde el runtime de la aplicación.
2. npm ci (en entorno aislado de evaluación) y npm run measure. El script compara los diez tipos pasando por ambos esquemas y mide bundle minificado gzip/Brotli; el resultado queda en .output/report.json. No representa el tamaño definitivo con comandos, UI, sanitización y node views completos. El mount de ambos candidatos es deliberadamente de lectura.
3. Gate separado: licencia transitiva/security audit, bundle completo <=300 KiB gzip, transacciones estructurales/IDs y undo, selección multibloque, clipboard permitido y rechazo de HTML activo, IME físico, Safari/iPad, accesibilidad, 150 bloques, continuidad PresentationHost y los 4 temas. No aprobar ADR 004/018 hasta completar.
Fuentes: https://tiptap.dev/docs/editor/getting-started/install/vanilla-javascript ; https://tiptap.dev/docs/editor/core-concepts/schema ; https://www.npmjs.com/package/@tiptap/core?activeTab=versions ; https://www.npmjs.com/package/@tiptap/pm?activeTab=versions ; https://www.npmjs.com/package/prosemirror-model ; https://www.npmjs.com/package/prosemirror-state ; https://www.npmjs.com/package/prosemirror-view ; https://prosemirror.net/docs/ref/

## Candidato elegido
El mantenedor seleccionó Tiptap. ProseMirror directo permanece como control comparativo. mountEditable es un punto de entrada experimental sin UI de producto; los comandos del controlador son explícitos y el JSON rechazado se expone al consumidor para recuperación. No activar en shell hasta integrar recuperación y validar comportamiento. El runner existente continúa midiendo ambos candidatos (incluye ahora código del mount Tiptap exportado; comparar con bundle completo de UI en gate separado).

## Laboratorio visual Tiptap (no ejecutado)
Tras aprobar e instalar las dependencias del directorio según el procedimiento anterior, ejecutar npm run lab y abrir http://127.0.0.1:4181/. Es un documento de prueba independiente con los cuatro perfiles, toolbar, selector, referencias y recuperación. No activa rutas públicas ni modifica el shell. La consulta se limita a texto ficticio. La UI aún no dispone de drag, importación HTML, edición estructural completa de listas ni recuperación persistente.

## Shell integrado
El mismo servidor manual ofrece /shell con Tiptap inyectado como fábrica, catálogo del fixture común, PresentationHost y conmutación explícita al editor alternativo. / conserva el spike independiente. El servidor sin dependencias del laboratorio UI original continúa usando el editor nativo. La preferencia es solo por documento en memoria. No hay despliegue ni instalación automática.

Smoke manual del shell integrado: WORKSPACE_BROWSER=chromium npm run smoke o WORKSPACE_BROWSER=webkit npm run smoke, con Playwright disponible en WORKSPACE_PLAYWRIGHT_ROOT (o instalación local autorizada). No se ejecuta automáticamente. Conservación de selección rica limitada al mismo vector de revisiones; cambio de motor conserva contenido e historial, no garantiza traducción de selección.

## Revisión de dependencias (diferida)
Después de generar lock v3 y antes de instalar: npm run review:dependencies. Informe .output/dependencies.json con hash del lock, errores e inventario para revisión manual. No acredita ausencia de vulnerabilidades. Ver docs/workspace/WORKSPACE_G3_DEPENDENCIES_V1.md. npm run measure ahora incluye shell integrado y CSS; npm run performance usa /performance. Los mounts enriquecidos del laboratorio son editables, a diferencia del round-trip de esquema.

## Lecturas (06A.3)

`/readings` en el servidor loopback: asignaciones ficticias, filtros y seguimiento local, consulta bibliográfica mediante PresentationHost y Tiptap montado. Sin conexiones ni persistencia. Smoke acumulado ampliado, ejecución diferida.
