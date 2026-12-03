# Sistema de diseño y experiencia

Preservar Predeterminado (editorial), Territorio (cartográfico), Marginalia (manuscrito ornamental), Observatorio (celeste), claro/oscuro y tema guardado actual. Reutilizar tokens y resolver tema único; no crear una segunda preferencia. Ornamentos subordinados a lectura, jerarquía, contraste y rendimiento; sin animaciones disruptivas ni layout shift.

## Shell
Entrada Mesa de Trabajo desde perfil, acceso a proyectos y página reciente. Navegación izquierda: proyectos/páginas; centro: editor/módulo; derecha: fuentes/notas/conceptos contextual. Atajos opcionales y menú de bloques por barra o botón visible. Páginas libres y plantillas editables. Módulos existentes siguen disponibles sin pasar por editor. Estado vacío, error con reintento, sin conexión, conflicto y guardado real.

## Responsive
320/390: navegación drawer, editor único, inspector como panel/modal accesible, respetar safe areas, teclado y scroll. 768/1024: tablet como entorno de escritura, split adaptable, paneles colapsables, orientación y drag/touch. 1440+: tres paneles redimensionables con mínimos. No hover obligatorio; alternativas a arrastre por teclado y menú. No bloquear pellizco global. Foco devuelto al cerrar modales; aria labels, navegación lógica, movimiento reducido, contraste WCAG 2.2 AA objetivo (no certificación). Comprobar temas y modo en cada tamaño; Safari iOS/iPad físico o declarar limitación del emulador.

## Guardado visible
No changes / guardando / guardado confirmado / sin conexión con cambios pendientes / conflicto / error. Antes de abandonar contexto con borrador no confirmado, ofrecer conservar o descartar explícitamente; no restaurar contenido de otra sesión. No afirmar recuperación tras recarga si no existe. Acciones destructivas con nombre del objeto y consecuencias; exportación iniciada por usuario.

## Rendimiento
Editor lazy, no listeners por cada bloque fuera de vista, paginación del árbol y listados, virtualización si medición lo exige. Baseline y presupuesto cuantitativo se fijan en 00C/03: tamaño comprimido, arranque, latencia y costo Firestore. Medir no regresión de motor público con flag apagado.

## Especificación detallada
Ver [NAVIGATION](WORKSPACE_NAVIGATION_V1.md) y [EDITOR_CONTRACT](WORKSPACE_EDITOR_CONTRACT_V1.md) para páginas, accesos, foco, historial, referencias académicas y comportamiento de edición. No presentar módulos futuros como disponibles.

## Diseño componible
Una capa de tokens semánticos y primitives compartidas para las cuatro apariencias; mantener selector de tema, comportamiento y preferencias actuales. Ornamentación por shell, no duplicación de botones/paneles/modales. Ver [COMPONENT_SYSTEM](WORKSPACE_COMPONENT_SYSTEM_V1.md) para contratos y CSS aislado.

## Sencillez sin perder identidad visual
GOV-17: priorizar el área de trabajo, controles comunes reconocibles y divulgación progresiva de opciones avanzadas. Modo concentración reversible, sin ocultar estado de guardado ni salida. Mantener los cuatro temas ornamentales y composición responsive, sin superponer controles. No confundir simplicidad de interacción con estética minimalista. Ver [USABILITY](WORKSPACE_USABILITY_V1.md).

## Composición de superficies
GOV-18: utilizar PresentationHost y primitivas compartidas para inline, side, modal y full. Side no modal junto al editor solo si hay espacio; móvil usa sheet o consulta completa reversible. Centralizar overlays/foco/scroll y tokens; evitar anchos rígidos, solapamientos y remontaje de editor. Ver [PRESENTATION_HOST](WORKSPACE_PRESENTATION_HOST_V1.md).
