# Arquitectura técnica

## Separación de planos
Público: GitHub Pages, motor federado, OpenAlex Philosophy/DuckDB, fuentes, autoridades, revistas y Atlas bibliográfico; no depende de la mesa. Privado: Firebase Auth y Firestore, perfil y mesa; Supabase permanece para su finalidad analítica existente, no como réplica de notas. El repositorio público nunca contendrá datos reales de investigadores.

## Capas
- Presentación: entrada mesa.html propuesta, navegación por proyecto, sidebar adaptable, editor central, panel contextual. Enlace al perfil existente y retorno; feature flag desactivada por defecto.
- Aplicación: coordinador de sesión, casos de uso, estados de guardado, carga perezosa y cancelación por generación de contexto UID/proyecto/página.
- Dominio: entidades, validadores puros, registro de bloques, relaciones y contratos portables; sin Firebase ni DOM.
- Adaptadores: repositorios Firestore, biblioteca/cuaderno, bibliografía, Atlas, export, IA opcional. Ningún acceso directo desde componentes de edición.
- Infraestructura: build estático, dependencias fijadas, pruebas Node y emulador, sin servidor nuevo como condición del MVP.

## Organización propuesta
js/workspace/{core,navigation,pages,blocks,editor,persistence,integrations,protocol,concepts,arguments,reading,writing,export}/; css/workspace/; mesa.html. No mover módulos heredados. Cargar editor únicamente al abrirlo. Adaptadores invocan APIs existentes sin duplicar listeners ni contratos. Mantener rutas y deep links públicos. No crear test subdirectorio sin incorporarlo a npm test.

## Editor
Comparar Tiptap Core/ProseMirror, BlockNote u otra opción compatible y edición manual simple. Tiptap es candidato preferente por soporte de JS sin framework y núcleo MIT; no se aprueba paquete ni versión aún. Spike aislado debe demostrar JSON portable, clipboard, IME, teclado, selección, undo/redo, nodos de referencia, Safari/iPad, tamaño del bundle, licencias, sin SaaS obligatorio. Persistencia canónica propia, adaptador editor bidireccional y pruebas de round-trip. No HTML arbitrario persistido como fuente de verdad.

## Integración
Un bloque referencia una entidad existente mediante identificador tipado y ámbito, no copia mutable de su cuerpo. Una cita insertada como snapshot textual deliberado conserva proveniencia y revisión. Consultar metadatos originales sin modificar corpus. Las vistas de conocimiento derivan de las relaciones manuales y sugeridas, distinguiéndolas. Dependencias de dominio apuntan hacia adentro. No usar Atlas como almacenamiento.

## Fuentes técnicas
- https://tiptap.dev/docs/editor/getting-started/install/vanilla-javascript
- https://tiptap.dev/docs/editor/getting-started/overview
- https://firebase.google.com/docs/firestore/manage-data/transactions
- https://firebase.google.com/docs/firestore/quotas

## Componentes compartidos
[COMPONENT_SYSTEM](WORKSPACE_COMPONENT_SYSTEM_V1.md) define shared/dom, shared/ui, lifecycle y componentes académicos compuestos. Código nuevo se organiza por responsabilidades; no mover legacy automáticamente. shared es neutral, sin imports de Firebase, IA, editor o features; dependencias hacia contratos puros y adaptadores. UI recibe datos y callbacks, no escribe directamente.
