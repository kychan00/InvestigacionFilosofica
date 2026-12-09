// Exercise the real existing legacy writers against the exact release candidate.
process.env.WORKSPACE_RELEASE_LEGACY="1";
await import("./workspace-legacy-compat.test.mjs");
