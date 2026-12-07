# Fase 06A — Lecturas y bibliografía: contrato local V1

Baseline verificada: 66ab2a9, ejecución 47881474809 (713 unitarios, 98 emulador, 7/7 jobs). No reabrir G5 ni afirmar aprobación formal de gates; continuar solo en preparación aislada.

## Identidades y fuentes existentes

- `users/{uid}/library/{workId}` es biblioteca privada; `users/{uid}/projects/{projectId}/works/{workId}` es asignación de lectura. `attachWorkToProject` de user-data.js conserva el ID normalizado y escribe subprojectId y fechas. No se ha encontrado rol/estado/progreso en ese escritor. No añadir campos productivos aún.
- `users/{uid}/workBibliographies/{workId}` contiene ficha privada compartida por cuenta: edition, bibliography, updatedAt. `saveWorkBibliography` usa normalizeWorkBibliography; `workBibliographicDefaults` y formatApa son herramientas existentes. La ficha de cuenta no es asignación de proyecto ni captura histórica.
- Las notas y citas mantienen su propia evidencia de edición y localizador. Nunca reescribirlas al cambiar clasificación, progreso o ficha actual. No identificar ediciones por título.

## 06A.1 — modelo inicial

`createSyntheticReadingPlan` acepta únicamente proyección sintética de proyecto, fija durante la vida del modelo. Reutiliza workProject ref, no duplica obra, ni bibliografía, ni notas. Guarda en memoria solo estado explícito por ID y revisión local (0 inicialmente; no representa revisión Firestore). No ofrece comandos remotos. La misma obra en dos proyectos puede tener roles distintos (A05). Sin rol ni estado conocido: null; estados toRead/reading/studied y roles primary/secondary opcionales. Páginas positivas enteras o null; ambas declaradas por usuario; rechazar avance mayor que total, nunca deducir porcentaje, completar lectura o inferir extensión de una edición desde cita (A06). El porcentaje representa posición declarada/total, no páginas efectivamente leídas. Cambiar edición no remapea avance automáticamente; una futura UI deberá advertir y permitir ajuste explícito. No-op no incrementa revisión; conflicto preserva estado, no escritura last-write-wins. Cierre limpia mapa local; valores ya devueltos no pueden revocarse retroactivamente.

No usar con SDK autorizado ni tratar identidad synthetic como autenticación. No importar estado entre cuentas, ni reusar modelo tras cambio de scope. Snapshot fijo: renovación/retirada de lectura requerirá reconciliación explícita en siguiente contrato; no conservar estado sobre asignación retirada por mera coincidencia de título.

## Siguientes cortes

06A.2: proyección bibliográfica con fichas existentes y procedencia explícita (registrada/consultada/desconocida), reutilizar APA, revisión de metadatos incompletos A07, sin copiar fichas persistentes. 06A.3: vista compacta de lecturas y filtros de estado/rol, detalle por PresentationHost, cuatro temas, continuidad de edición. 06A.4: bibliografía revisable y exportación progresiva; preservar distintas ediciones y capturas. 06B: diseño de adaptación autorizada y almacenamiento de metadatos de asignación, auditoría de compatibilidad y emulador antes de cualquier activación real.

Ocho regresiones escritas, sin ejecutar. No modificar reglas, codec, rutas productivas, backup ni formatos de cita. Revisión local no equivale a G6 o seguridad aprobados. [skip ci], sin merge/deploy.

## 06A.2 — proyección bibliográfica y procedencia

Se añade createSyntheticReadingBibliography, vista acotada del mismo snapshot sintético de proyecto con colección explícita bibliographies (ID canónico de workBibliographies, edition, bibliography, updatedAt opcional no proyectado). Solo asignaciones existentes; no emparejar por título, no mostrar fichas ajenas al proyecto, duplicados rechazados. La ficha registrada usa captureNoteSource/workBibliographicDefaults; la ficha privada usa normalizeWorkBibliography y formatApa existentes. Normalización de ficha heredada incompatible o con campos futuros no se aplica silenciosamente: estado incompatible, sin sustitución por catálogo. No inferir edición consultada desde ficha privada, que pudo ser precargada; consultation notEstablished. El preview privado no ofrece al formatter ningún dato de fallback de la obra registrada. Año desconocido conserva null y APA s. f. con advertencia; referencia incompleta no disponible como lista de exportación. Formateador legado puede limitar autoría a 40: si el registro supera ese límite, se bloquea su referencia candidata. La ficha registrada es propuesta de catálogo, no prueba de consulta. Notas/citas y sus snapshots no se mutan. La proyección no otorga autorización, no es persistencia y no certifica validez académica; aún no hay revisión/confirmación de exportación ni elección de múltiples ediciones dentro de una misma asignación. Diez regresiones nuevas diferidas. Siguiente 06A.3 interfaz reutilizable.

## 06A.3 — primera superficie funcional de lectura

Ruta loopback /readings, datos ficticios, CSP sin conexiones. Vista reutilizable con Button/SearchField y lifecycle; filtro por título, clasificación y estado, paginación 20, formulario local explícito de guardar/cancelar conservado al filtrar y consultar. Tiptap no se reemplaza al renderizar resultados. Consulta bibliográfica reutiliza renderer y PresentationHost inline/side/modal/full, con ambas procedencias y advertencias; sin modificar fichas. Cuatro unitarios y escenario smoke ampliado, pruebas diferidas. Sin persistencia ni integración de perfil. Siguiente 06A.4 revisión y exportación.
