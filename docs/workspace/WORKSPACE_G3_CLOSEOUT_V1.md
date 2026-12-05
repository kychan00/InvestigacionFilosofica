# G3 — preparación de cierre (NO APROBADO)
Estado: implementación local en auditoría estática. El mantenedor seleccionó Tiptap, no autorizó instalación/CI intermedia. No hay lock auditado, evidencia de ejecución ni aprobación de ADR 004/018. Fase 04 no habilitada.
## Evidencia exigida
| Control | Criterio de aprobación | Evidencia |
|---|---|---|
| Contratos | 10 tipos, 8 marcas, IDs y revisiones; referencias atómicas intactas | Unitarios y round trip exacto |
| Historial | Una operación lógica, sin pérdida ni mutación parcial | Unitarios y smoke |
| Recuperación | Borrador inválido, stale, composición, fallo de montaje y fallback | Unitarios y browser |
| Dependencias | Versiones resueltas, integridades, licencia de todos los paquetes, revisión de vulnerabilidades | Lock revisado y auditoría registrada |
| Bundle | <=300 KiB gzip; medir shell integrado y CSS además de candidatos aislados | .output/report.json |
| Navegación | Una instancia de editor durante consulta inline/side/modal/full, selección y foco | Chromium/WebKit |
| Accesibilidad | Navegación Tab sin trampa, zoom, contraste, foco y nombre accesible | Evidencia manual, navegador |
| Dispositivos | Escritorio, 768 px, 390/320 px, iPad y Safari/iOS reales | Capturas y registro manual |
| Clipboard | Coincidencia texto, marcas, contenido activo, sin solicitudes externas, copy/cut | Unitarios, smoke y dispositivo real |
| Rendimiento | 150 bloques, sin bloqueo visible, sin reconstrucción por pulsación; medir en entorno descrito | Registro de latencias y perfiles |
| Aislamiento | Sin Firebase, datos reales, despliegue o cambios de runtime anterior | Diff contra main y solicitudes de red |
## Secuencia diferida
1. Revisar inventario de cambios y contratos pendientes. Resolver errores de código antes de ejecutar suites.
2. Desde raíz, node --test tests/workspace-*.test.mjs; ejecutar también suites de UI compartida y suite completa según gate final.
3. Desde scripts/qa/workspace-editor-spike, generar y revisar lock, licencias e integridades; auditar vulnerabilidades, instalar en entorno aislado y ejecutar npm run measure. Registrar revisión exacta, Node/npm, navegador y sistema. No confundir versión fijada con versión resuelta.
4. Ejecutar smoke del lab original e integrado con Chromium y WebKit; verificar dispositivos reales, perfiles claro/oscuro y teclado/IME. Medir 150 bloques.
5. Registrar resultados, fallos y correcciones. Repetir gates afectados. Aprobar ADR 004/018 y G3 solo con evidencia satisfactoria y revisión del mantenedor.
## Riesgos abiertos
- Tiptap y ProseMirror aún no ejecutados; compatibilidad exacta del esquema y comandos sin verificar.
- Selección multibloque para formato es experimental; pegado/corte multibloque no soportado, copy plano. Outdent conservador.
- Borradores y preferencias solo en memoria; sin recuperación tras recarga.
- Medición integrada suma gzip independiente del JS y CSS, incluyendo CSS no minificado: criterio conservador, no predice caché ni tiempo de red.
- No confundir finalización de implementación con aprobación técnica. No activar persistencia, rutas públicas ni beta con este documento.

### Benchmark preparado (no ejecutado)
Ruta loopback /performance con 150 bloques sintéticos mixtos. WORKSPACE_BROWSER=chromium npm run performance y equivalente webkit (Playwright externo autorizado). Registra mount wall-clock, 40 latencias beforeinput→requestAnimationFrame, p50/p95/máximo, sistema y navegador, identidad de raíz y extremos sin edición, undo de 40 operaciones y ausencia de red externa. Umbrales provisionales de revisión: p95 <=50 ms y máximo <=150 ms; no constituyen evidencia ni certificación de dispositivo. Reportes .output/performance-{engine}.json. Debe repetirse con hardware representativo y añadir IME/portapapeles físicos. La medición de latencia no incluye coste anterior al evento ni garantiza presentación efectiva de frame.

### Dependencias
Ver [WORKSPACE_G3_DEPENDENCIES_V1.md](WORKSPACE_G3_DEPENDENCIES_V1.md). Control offline preparado, evidencia real pendiente. No sustituye auditoría npm, comprobación de grafo instalado ni revisión de licencias.
