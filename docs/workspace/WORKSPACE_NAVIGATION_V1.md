# Fase 00C — Navegación, páginas y personalización

Estado: propuesta de interacción. La mesa complementa perfil.html; no modifica rutas públicas. Entrada propuesta mesa.html detrás de flag apagado. Reutilizar sesión, tema y acciones existentes.

## Mapa funcional
Raíz personal: Inicio, páginas libres, recientes, favoritos, papelera; biblioteca/autores guardados como acceso al módulo existente. Proyectos: cada proyecto existente aparece una vez; conserva subproyectos y asignaciones. Dentro de proyecto: inicio, árbol de páginas y accesos a biblioteca, bibliografía, cuaderno, Tabloide, Atlas, protocolo, conceptos, argumentos, escritura y bitácora según disponibilidad de fase. Los módulos no implementados no se presentan como operativos. No crear copias de las páginas al cambiar tema o dispositivo.

## Navegación y estado
- Ruta propuesta mediante hash privado: #/personal/page/:pageId o #/project/:projectId/page/:pageId y vistas de módulo permitidas. No UID, correo, texto, título o citas en URL. IDs opacos, validación de longitud/formato y listas de vistas. No asumir que un deep link concede acceso. Excluir URLs privadas de analítica, referrer y logs; si no se puede asegurar, usar estado interno sin deep link hasta gate de privacidad.
- Resolver auth y verificación antes de leer cualquier ámbito; no bloquear shell por hidratación de perfil. Sesión invalidada, proyectos inexistentes y rutas ajenas muestran estado genérico sin revelar existencia. Volver al perfil conserva funciones previas.
- Orden de restauración: ruta explícita válida > última página confirmada para UID > inicio. Ajustes solo en workspace/settings, no modificar tema existente. Foco y scroll por página en memoria; paneles colapsables preferencia de cuenta, sin guardar contenido.
- Cambiar proyecto/página: inspeccionar borrador sucio, intentar flush o mostrar opciones guardar/reintentar, conservar local si autorizado, descargar borrador o descartar. No cambiar silenciosamente ni quedar atrapado ante fallo de red.
- Árbol de páginas: expandir/colapsar, crear página raíz/hija, renombrar, mover dentro del mismo ámbito, duplicar página con IDs nuevos y refs conservadas, archivar en papelera, restaurar. Máx 8 niveles propuesta. No permitir ciclos. Tras mover, actualizar breadcrumb. No mover página entre proyectos en V1 inicial; duplicación/import explícita futura. Subproyectos siguen siendo agrupadores de obras, no se reinterpretan como páginas.
- Vista de proyecto: estado del proyecto, pregunta existente, lecturas recientes, accesos a notas, tareas. Sin métricas artificiales de avance filosófico. Página libre vacía editable sin formulario obligatorio.
- Personalización: elegir título, icono de catálogo, posición, favoritos, plantilla inicial; no HTML/CSS arbitrario ni imágenes externas cargadas automáticamente. Preferencias por usuario; favoritos privados y refs rotas reparables. Iconos/favoritos son ampliación de contrato pendiente; fase 02 usa título/orden y datos mock hasta aprobación de campos.
- Plantillas: libre, protocolo, ficha, ensayo y estado del arte. Instancian estructura editable y no rellenan citas, hipótesis o datos sin intervención. No sobreescribir página existente al aplicar plantilla.

## Diseño por dispositivo
Escritorio: navegación izquierda, página centro, inspector derecho con fuentes, notas y referencias. Tablet horizontal: dos paneles o tres si caben; vertical: editor + panel colapsable. Móvil: un panel, drawer de navegación, inspector como sheet accesible. Menú de inserción mediante / y botón visible; gestos nunca sustituyen teclado, botones y lectores de pantalla. Respetar cuatro temas, claro/oscuro, safe areas, scroll, reducción de movimiento y contraste. No bloquear pellizco global. La decoración nunca se superpone a controles o texto.

## Casos de aceptación
N01: usuario sin proyectos crea página personal tras habilitar V1; N02: abrir proyecto anterior conserva biblioteca y notas; N03: enlace a página borrada o UID distinto no revela datos; N04: cambiar página con guardado fallido conserva borrador; N05: navegación atrás/adelante y restauración de sesión no mezclan proyectos; N06: mover a descendiente rechazado; N07: mismo proyecto en móvil/tablet/escritorio, acceso a cuaderno y Atlas sin duplicación; N08: flag apagado mantiene perfil; N09: cambio de tema no reinicia editor ni pierde selección. No ejecutar estos casos en fase documental.

## Prioridad de navegación (GOV-17)
Organizar, consultar y escribir son intenciones principales, no modos separados ni almacenes nuevos. Mantener acceso directo a última página, proyecto y creación libre, contexto visible y retorno estable. Agrupar herramientas especializadas; evitar navegación redundante, modal sobre modal y configuraciones previas obligatorias. Panel contextual para fuentes/notas sin abandonar borrador, con alternativa de vista completa accesible. Ver [USABILITY](WORKSPACE_USABILITY_V1.md) para objetivos U01–U10.

## Superficies de apertura (GOV-18)
Abrir aquí mismo (inline), panel derecho (side), modal o página completa (full). El clic habitual usa predeterminado contextual; menú «Abrir en…» y controles de ampliación/cierre permiten elegir sin duplicar rutas ni datos. Full participa en history; vistas contextuales preservan ruta y retorno. RequestedMode y effectiveMode separados para fallback responsive. Ver [PRESENTATION_HOST](WORKSPACE_PRESENTATION_HOST_V1.md) para límites de superficies, transiciones y recuperación.
