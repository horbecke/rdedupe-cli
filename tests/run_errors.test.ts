import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { run } from "../src/cli.ts";

test("run exits 2 when the input file is missing", () => {
  const lines: string[] = [];
  const code = run(["missing-file.jsonl"], (line) => lines.push(line));
  assert.equal(code, 2);
  assert.match(lines[0], /cannot read/);
});

test("run exits 1 when a jsonl line is broken", () => {
  const dir = mkdtempSync(join(tmpdir(), "rdedupe-errors-"));
  const file = join(dir, "broken.jsonl");
  writeFileSync(file, '{"response":"ok"}\n{broken\n');
  const lines: string[] = [];
  const code = run([file], (line) => lines.push(line));
  rmSync(dir, { recursive: true, force: true });
  assert.equal(code, 1);
  assert.match(lines[0], /line 2/);
});
