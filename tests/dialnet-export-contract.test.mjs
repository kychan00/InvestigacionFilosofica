import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
test("Dialnet local corpus export offline contract",()=>{const r=spawnSync("python3",["-B",fileURLToPath(new URL("./dialnet_export_test.py",import.meta.url))],{encoding:"utf8",timeout:30000});assert.ifError(r.error);assert.equal(r.status,0,(r.stdout||"")+(r.stderr||""));});
