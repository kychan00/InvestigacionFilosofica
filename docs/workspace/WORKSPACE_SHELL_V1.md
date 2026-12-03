# Fase 01 — Workspace Shell, primera composición aislada

Autorización: el mantenedor pidió continuar después de comprobar las cuatro verificaciones verdes y presentar explícitamente el siguiente paso de shell sintético. Se limita a la vista previa local de solo lectura; no cierra D1/00 ni autoriza persistencia, publicación o cambios de perfil.

## Implementación
- js/workspace/features/shell.js compone las primitivas, tarjetas, botones, StateView y PresentationHost ya existentes; css/workspace/shell.css se carga solo en el laboratorio.
- Navegación en memoria con rutas permitidas, contexto de proyecto y retorno, sin URL privada ni historial del navegador aún. Inicio, recientes, proyectos, biblioteca, cuaderno, documento de ejemplo.
- Tres intenciones principales, acceso directo al último documento de ejemplo, menú plegable bajo 1024 px, cuatro apariencias y claro/oscuro. Se conservan los tokens compartidos; ornamentación inicial acotada, no paridad visual final.
- Consulta en las cuatro modalidades mediante el mismo host; en estrecho se adapta a full. Una consulta activa, sin edición ni guardado real. Atlas, papelera, editor y módulos no implementados no aparecen como controles falsos.
- Flag enabled=false por defecto; solo el fixture local lo activa. No se crea mesa.html estática, ni enlace desde perfil, ni imports de Firebase. El flag no constituye control de autorización para datos privados.

## Ver localmente
node scripts/qa/workspace-ui-lab/server.mjs
Abrir http://127.0.0.1:4179/shell en el mismo equipo. Solo loopback y rutas allowlist; datos ficticios. El repositorio es público y el código fuente puede ser visible, no almacenar datos reales.

## Evidencia previa
Head e57958e: 4/4 jobs success. Core Health: 1102/1102 pruebas totales, incluidos 39 casos workspace; Chromium y WebKit 46/46 cada uno, Mobile UI success. Gates de dispositivo físico, paridad de estilos legacy, seguridad y auditoría de escritores pendientes. Esta evidencia valida la base previa, no el shell nuevo.

## Gate de esta entrega
Pruebas de navegación pura y smoke de shell en tres anchos y cuatro apariencias/ambos modos, consulta en superficies, retorno, foco de título y ausencia de errores. Resultados pendientes al incorporar. No declarar 01 cerrado antes de evidencia, ni habilitar edición o persistencia. Fase 02 ampliará modelo de páginas, no confundir rutas de ejemplo con páginas persistidas.
