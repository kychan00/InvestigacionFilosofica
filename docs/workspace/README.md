# Research Workspace V1 — Fase 00

Fecha: 2026-12-02. Estado: propuesta documental para revisión, sin implementación.
Baseline de auditoría: `35a61d16c05d1ec8f2bf4b02814dee16e359ce5a` (main). PR maestro en rama feature/research-workspace-v1; no merge automático.

La Mesa de Trabajo amplía el perfil privado sin sustituir el motor público, la biblioteca, los proyectos, el cuaderno, el Tabloide 2D ni los Atlas. Leer en este orden:
1. [Constitución](WORKSPACE_CHARTER_V1.md) y [gobernanza](WORKSPACE_GOVERNANCE_V1.md).
2. [Auditoría](WORKSPACE_BASELINE_V1.md), [arquitectura](WORKSPACE_ARCHITECTURE_V1.md), [decisiones](WORKSPACE_ADR_REGISTER_V1.md).
3. [Contratos](WORKSPACE_DATA_CONTRACTS_V1.md), [epistemología](WORKSPACE_EPISTEMOLOGY_V1.md), [seguridad](WORKSPACE_SECURITY_V1.md), [IA](WORKSPACE_AI_POLICY_V1.md).
4. [Diseño](WORKSPACE_UI_DESIGN_V1.md), [migración](WORKSPACE_MIGRATION_V1.md), [pruebas](WORKSPACE_TEST_STRATEGY_V1.md), [roadmap](WORKSPACE_ROADMAP_V1.md).

Precedencia: reglas de seguridad y conservación > contratos aprobados > arquitectura > UI. ADR aceptados anteriores siguen vigentes; estas nuevas decisiones son propuestas. ARCHITECTURE.md conserva texto histórico desactualizado respecto a identidad/persistencia; este expediente documenta el delta sin reescribir otras líneas de trabajo. No se ha comprobado el despliegue real ni ejecutado pruebas en esta fase documental. La aprobación del mantenedor, auditoría de rutas y cierre de gates correspondientes preceden cualquier cambio funcional.
