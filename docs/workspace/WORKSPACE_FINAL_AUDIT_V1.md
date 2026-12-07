# Fase 13 — Auditoría de integración y preparación de validación

Corte 13A: revisión estática de contratos de 10–12 y límites de restauración. No es resultado de pruebas ni certificación. PR #426 sigue draft; feature desactivada. No merge, deploy, permisos o datos reales.

## Defectos concretos corregidos
1. Bloqueo A13: el decodificador Workspace V1 clasificaba citationRef V2 como versión desconocida a efectos de importación, aunque su evidencia sí tiene validador estricto. Añade clasificación archiveRestorable separada. Importación V1 genérica conserva restorable=false; solo el modo de archivo sintético admite V2 validada y remapea sourceSnapshot.workId. Cualquier otra versión desconocida bloquea la confirmación. No cambia el contrato writable de V1, reglas ni adaptadores productivos.
2. El repositorio de inspección de archivo se preparaba vacío pero no volvía a comprobarlo al confirmar. Se verifica el aislamiento tanto en prepare como commit y el ámbito importado queda paused/read-only. Sesiones no pueden escribir páginas en una copia de inspección. V1 ordinario permanece activo.
3. Selección de biblioteca por recorrido recursivo genérico permitía interpretar un objeto arbitrario de bloque desconocido como referencia. Solo se recorren rutas tipadas de workRef/citationRef V1 y definiciones/evidencias académicas; no se amplía biblioteca por payload desconocido.
4. Comparación de snapshot y proyección de cuaderno no cubría campos bibliográficos que la proyección omite. Se reconstruye y compara la bibliografía con el snapshot capturado, falla conflicto si cambia y cierra la proyección temporal.

Cinco regresiones adicionales escritas. Sin ejecución.

## Matriz de evidencia y bloqueos
- A01–A07 y A15/A16: evidencia histórica parcial en ejecución 47921544914 (78da107), 827 unitarios y 128 emulador; ambos navegadores y benchmarks. No prueba de HEAD actual. Revisar compatibilidad de lectura/autorización real y corpus.
- A08–A14: candidatos locales, pruebas nuevas sin ejecutar, no persistencia remota de registros avanzados. Verificar historiales, relaciones, V2, Markdown, revisión bibliográfica, archivo project V1/V2, privacidad, recuperación y continuidad del mismo editor.
- U01–U10/P01–P12: recorridos, accesibilidad, móvil y modos, cuatro temas y dos luminosidades; el smoke automatizado no sustituye la revisión humana ni tareas de usabilidad.
- G6: pendiente round trip reproducible de proyecto integral, datos reales no autorizados, restore actualmente inspección sintética; metadatos legacy y adjuntos fuera del contrato.
- G7/G-S2/G-S3: NOT_APPROVED. Persistencia autorizada integral, inventario de escritores, purga/cuenta y subcolecciones, concurrencia, límites/costos, revisión de configuración real, privacidad/retención, plan rollback y aprobación humana no demostrados. No habilitar beta por éxito del smoke.
- Última evidencia histórica 955 casos; acumulado escrito 1022 (67 adicionales unitarios pendientes), más nuevos escenarios Chromium/WebKit. Recuento de código, no resultados.

## Siguiente operación
Una única ronda acumulada del workflow workspace-validation.yml, sobre SHA exacto y solo mediante autorización explícita del mantenedor. Siete jobs: unitarios/sintaxis/benchmark memoria, emulador, dependencias, Chromium y WebKit editor, Chromium y WebKit persistente/SDK/IndexedDB. Recoger resultados y artefactos; si falla, diagnosticar y reparar sin relanzar hasta autorización. No confundir esta validación con suite general del repositorio o aprobación de producción. Mantener feature desactivada. Tras evidencia, decidir remanentes de integración y gates sin abrir funcionalidades nuevas.
