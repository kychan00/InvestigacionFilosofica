# Evidencia de validación 01A — corte inicial

Baseline de la evidencia: PR #426, head c6ba621d80b3de863fe26d072173a51d4eafaa75. Se revisó el registro real de GitHub Actions de deterministic-preflight, job 143956060779, run 47019120349; conclusión success. npm test se ejecutó como parte del workflow existente, no se ejecutó manualmente un deploy ni suite local. El registro incluye los 35 casos de workspace con resultado correcto: 10 fundamentos, 6 primitivas, 8 contenedores, 10 presentación, 1 servidor local. En el momento de lectura mobile-ui (run 47019120343, job 143956060255) estaba in_progress; no declarar su conclusión. El entorno local no resolvió github.com; no se clonó ni ejecutó el repositorio en el contenedor.

Enlace a evidencia: https://github.com/kychan00/InvestigacionFilosofica/actions/runs/47019120349/job/143956060779

## Browser gate
Nuevo workflow independiente workspace-ui-lab.yml, solo lectura, sin secretos, Firebase, cambios en package-lock ni despliegues. Playwright 1.56.1, instalado en prefijo temporal de CI, no dependencia runtime. Dos motores (Chromium y WebKit), 40 combinaciones por motor (4 apariencias × 2 luminosidades × 5 tamaños), más escenarios de cambio de ancho, bloqueo/escape, confirmación/foco, carga tardía/error, 50 ciclos y ausencia de excepciones/peticiones externas. Usa el servidor loopback real. Evidencia JSON y captura de fallo sintética. No equivale a Safari iOS real, teclado virtual, VoiceOver ni auditoría WCAG completa. Los temas se ejercitan con fallback de tokens, todavía no con todo el CSS legacy. No medir fugas de memoria por el smoke.

Estado al incorporar el workflow: nuevo código de pruebas, ejecución aún pendiente; no atribuirle resultado de la suite anterior. Fase 01A no cerrada hasta revisar evidencia, corregir fallos y registrar límites. Fase 00 y aprobación de shell continúan pendientes.

## Primer gate de navegador — head 62f5b57
Chromium: 46/46 escenarios aprobados (job 143958602151). WebKit: fallo en la última comprobación de ausencia de errores de runtime (job 143958602505); mensaje exacto: ResizeObserver loop completed with undelivered notifications. Los 45 escenarios anteriores se completaron antes de esa aserción, según el flujo secuencial del script. No equivale a aprobar WebKit. Core health: success. Mobile UI: en curso al consultar.

Corrección: se introduce observeWidth, reutilizada por SplitPane y PresentationHost; observa ancho, coalesce notificaciones, aplica cambios en requestAnimationFrame fuera del callback de ResizeObserver y cancela frame/observer al destruir. SplitPane evita escrituras DOM idénticas. Se conserva sin cambios la aserción de cero pageerror en browser-smoke; no se filtra ni silencia el error. Se añaden pruebas unitarias de coalescencia, cambios solo de altura y limpieza. Causa probable: mutación síncrona de geometría observada durante la entrega del observer; verificar hipótesis en nueva ejecución. Corrección pendiente de resultados.

Evidencia: https://github.com/kychan00/InvestigacionFilosofica/actions/runs/47019877601

## Gate corregido — e57958e
Cuatro jobs completados success. Core Health job 143961042494: 1102/1102, cuatro nuevas pruebas de observeWidth correctas, total workspace 39. Chromium job 143961042941 y WebKit job 143961043402: 46/46 por motor, sin pageerror. Mobile UI job 143961042350: success. Evidencia https://github.com/kychan00/InvestigacionFilosofica/actions/runs/47020610301 . Aprobación automatizada de base 01A, no auditoría física, WCAG integral ni cierre de 00. Shell nuevo requiere sus propios resultados.

## Gate del shell — 1d4330b
Los cuatro jobs finalizaron success: Core Health 1105/1105 (42 pruebas workspace), Chromium 70/70, WebKit 70/70, Mobile UI success. Evidencia: https://github.com/kychan00/InvestigacionFilosofica/actions/runs/47024773072 y https://github.com/kychan00/InvestigacionFilosofica/actions/runs/47024773029/job/143974879893. Último baseline validado antes de la pausa de CI solicitada por el mantenedor. No extiende evidencia a commits posteriores ni cierra las limitaciones de dispositivos físicos y gobernanza.
