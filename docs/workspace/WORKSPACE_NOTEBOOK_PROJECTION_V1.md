# Fase 05A — Cuaderno, citas y fuentes: proyección de solo lectura

Estado: primer corte aislado, no G5 aprobado. Baseline acumulada 04B.3: 9f391c5, run 47604889546 (598/598 unitarios, 84/84 emulador, ambos navegadores y benchmarks). No reabrir ni modificar recuperación estabilizada. Gates formales G3/G4, autorización real, seguridad y dispositivos físicos siguen pendientes.

## Inventario y decisiones

- Cuaderno actual: research-notes-model.js / research-notes-store.js. Canonical users/{uid}/projects/{projectId}/notes; source snapshot, body literal, type, locator, edition, bibliography, tags y relaciones. El store exige propietario verificado y proyecto activo para escrituras; no sustituirlo.
- Bibliografía existente: research-work-bibliography.js / research-citations-apa.js. Reutilizar, no inventar autores/ediciones ni crear copia persistente.
- Fuente library y asignación works tienen identidades tipadas independientes; referencias por ID, no título. IDs heredados permiten hasta 512 caracteres, mientras los bloques actuales requieren ASCII de hasta 128; reportar incompatibilidad sin rekey automático. Resolver migración explícita antes de producción.
- Notas V1 no tienen revisión entera obligatoria en create/update. No fabricar noteRevision, ni convertir updatedAt en revisión. El contrato actual permite ausencia de noteRevision; decidir captura y advertencias explícitas antes de emitir citationRef. Además, edition actual de bloque no conserva todos los campos de edición V1 (traductor, etiqueta, año original y URL); no perderlos silenciosamente.

## 05A.1

Adaptador notebook-projection.js: entrada de snapshot sintético explícito por cuenta y scope, sin Firebase, suscripciones reales o escrituras. Valida referencias con esquema existente, rechaza duplicados, aísla biblioteca de notas de proyecto, preserva cuerpo literal y metadatos, devuelve estado no disponible y diagnóstico de registros incompatibles. Límites provisionales 2,000 registros por colección y 8 MiB de proyección (no truncar). Keys del selector tipadas para colisiones entre biblioteca y asignación. Proyección inmutable de lectura, no segundo almacén. citationEvidence devuelve evidencia para futura captura explícita, sin generar bloque, conserva literal/fuente/edición/bibliografía/localizador y revisión null si ausente; retirada de lectura no borra evidencia. Sin acceso real ni prueba de seguridad multiusuario; etiqueta synthetic no es autorización. Nueve pruebas unitarias escritas, diferidas.

## Siguientes cortes

05A.2: contrato de snapshot de cita y compatibilidad con schema/codec/rules/export (no cambiar v1 silenciosamente); vista viva de noteRef y captura histórica diferenciadas. 05A.3: composición de catálogo con páginas y picker existente en fixture; preview de obra/nota, notas sin título y fuentes no disponibles. 05A.4: apertura inline/side/modal/full con PresentationHost, sin desmontar editor; cambios de nota en fixture, retirada de lectura y retorno de foco. 05B: adaptador de lectura owner-bound, alcance/cambio de cuenta, integración con cuaderno existente y emulador aislado; no activar producción sin gates. Casos A01–A04 y U/P pertinentes antes de G5.

No merge, deploy, cambios de datos ni ejecución de CI en este corte. Mantener PR único.
