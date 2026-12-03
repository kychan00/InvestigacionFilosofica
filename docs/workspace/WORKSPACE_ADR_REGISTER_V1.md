# Registro de decisiones propuestas

Todas las decisiones WS-ADR están en estado **proposed**; no equivalen a aprobación del mantenedor. Cada fila incluye contexto, alternativas, decisión y consecuencia. Las decisiones anteriores en research-vault siguen aceptadas.

| ID | Contexto / alternativas | Propuesta y consecuencia |
|---|---|---|
| WS-ADR-001 | Reescribir vs extender | Extender; conservar rutas y módulos, adaptadores. |
| WS-ADR-002 | Firebase vs migrar Supabase | Firebase privado existente; Supabase analítica separada. |
| WS-ADR-003 | Documento monolítico vs páginas/bloques | IDs y versiones granulares; requiere CAS y orden estable. |
| WS-ADR-004 | Editor manual vs Tiptap vs otros | Spike Tiptap preferido; decisión pendiente de licencia, pruebas y bundle. |
| WS-ADR-005 | Documento vs problema como unidad | Problema epistemológico, bloque informático; páginas libres; hereda ADR-001. |
| WS-ADR-006 | Compartir vs privado | Owner-only verificado, sin publicación en V1; reglas explícitas antes de writes. |
| WS-ADR-007 | Export propietario vs formatos abiertos | JSON canónico restaurable, MD y referencias; pruebas round-trip. |
| WS-ADR-008 | Copiar notas vs referenciar | Adaptador V1 y refs tipadas; citas históricas capturadas. |
| WS-ADR-009 | IA obligatoria vs optativa | IA optativa, trazable; no red privada por defecto. |
| WS-ADR-010 | Tema propio vs tokens existentes | Cuatro temas existentes, responsive y accesible. |
| WS-ADR-011 | Last-write-wins vs CAS/CRDT | CAS y recuperación; CRDT colaboración aplazado. |
| WS-ADR-012 | Activación masiva vs gradual | Flag apagado, opt-in y rollback no destructivo. |
| WS-ADR-013 | Scope directo proyecto vs raíz workspace | Proponer rutas ws* directas bajo P existente y ámbito personal fijo; evitar proyecto sombra. Pendiente aprobación y pruebas. |
| WS-ADR-014 | Caché persistente vs memoria | Memoria por defecto; recuperación durable requiere diseño/consentimiento. |

Para aceptar: registrar fecha, responsable, evidencia, versión y condiciones. Las decisiones 004, 013 y 014 requieren aprobación y validación técnica; 013 ya cuenta con propuesta física documentada. No instalar dependencias, modificar rules ni crear nuevas colecciones durante 00.

## ADR adicionales propuestos en 00C
| ID | Contexto / alternativas | Propuesta y consecuencia |
|---|---|---|
| WS-ADR-015 | Borrado legado vs coexistencia | Marca monotónica workspaceVersion; denegar deleting legado en proyecto marcado; papelera y purga privilegiada validada antes de beta. |
| WS-ADR-016 | Autosave por tecla vs CAS granular | Debounce por bloque, expectedRevision, operación idempotente acotada y checkpoints; no sobrescribir. |
| WS-ADR-017 | Costos sin límites vs presupuesto | Paginación, límites iniciales, presupuesto por sesión y verificación de facturación antes de beta. |
