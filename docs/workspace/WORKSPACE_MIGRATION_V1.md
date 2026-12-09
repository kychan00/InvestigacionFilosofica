# Compatibilidad, migración y recuperación

## Estrategia expandir y validar
0. Baseline de contratos, rutas y datos sintéticos con versiones heredadas. No exportar datos de producción al repo.
1. Crear nuevas rutas aditivas después de aprobar reglas y esquema; no mover datos actuales.
2. Lectura por adaptadores: proyectar proyectos y fuentes existentes, preservar IDs, notes V1, bibliografía, temas y deep links. No backfill obligatorio al iniciar sesión.
3. Migración por objeto idempotente, versionada, con precondición de revisión, dry-run, conteos, reporte de conflictos y rollback. No truncar ni rellenar datos desconocidos.
4. Activación voluntaria del UI; versión anterior conserva acceso a proyectos/notas. Mantener compatibilidad de lectores/escritores históricos; si no se puede garantizar, bloquear release.
5. Si falla, apagar flag para UI, detener escritores, conservar datos nuevos y acceso a exportación. Revertir reglas solo hacia versión segura compatible, no wildcard permisivo. No borrar colecciones para hacer rollback.

## Borrado
Ampliar el inventario de dependencias del proyecto y workspace; marcar deleting antes de barrer, impedir escrituras desde todos los adaptadores y rules; comprobar proyecto/scope padre; barrido por lotes idempotentes y reanudables; borrar raíz al final y verificar. Para páginas, papelera y política de descendientes; enlaces entrantes visibles como rotos o protegidos. No confundir detach de fuente con borrado de nota.

## Backup canónico
JSON versionado manifest+entities+relations+revisions+legacy snapshots; incluir ids estables, orden, ediciones, citas, tableros y enlaces; no UID/email/secretos. Binarios excluidos y declarados. Exportación iniciada por propietario; advertir que copia descargada no tiene protección de Firebase. Importar primero a ámbito nuevo tras validación completa, remapear referencias, mostrar dry-run, detectar formatos incompatibles, nunca sobrescribir sin elección explícita. Prueba round-trip semántica, no solo archivos existentes. MD/RIS/BibTeX/CSL-JSON/DOCX/PDF/LaTeX son exportaciones documentales, no backups por sí solas.

## Pendiente
Definir retención de papelera/revisiones, límites de tamaño, política de cuenta y restauración de backups, estrategia de imports parciales y versiones antiguas; resolver en 00C antes de escritura persistente. No ejecutar migración en Fase 00.
