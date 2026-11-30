import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

test("Dialnet OAI adapter offline contract (Python 3)", () => {
  const file = fileURLToPath(new URL("./dialnet_oai_test.py", import.meta.url));
  const run = spawnSync("python3", ["-B", file], { encoding: "utf8", timeout: 30000 });
  assert.ifError(run.error);
  assert.equal(run.status, 0, (run.stdout || "") + (run.stderr || ""));
});
