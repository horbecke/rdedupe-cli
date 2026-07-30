import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { jaccard, normalize, shingleSet, tokenize } from "../src/normalize.ts";
import {
  JsonlError,
  dedupeRecords,
  parseJsonl,
  similarityThreshold,
  summarize,
} from "../src/dedupe.ts";
import { parseArgs, run } from "../src/cli.ts";

test("normalize lowercases and strips punctuation", () => {
  assert.equal(normalize("  Add  An A-Record! "), "add an a record");
});

test("tokenize returns an empty list for blank text", () => {
  assert.deepEqual(tokenize("   "), []);
});

test("shingleSet builds overlapping bigrams", () => {
  const set = shingleSet("add an a record");
  assert.deepEqual([...set].sort(), ["a record", "add an", "an a"]);
});

test("jaccard handles identical and disjoint sets", () => {
  const left = shingleSet("ttl 3600 for the zone");
  const same = shingleSet("ttl 3600 for the zone");
  const other = shingleSet("mx priority changed at noon");
  assert.equal(jaccard(left, same), 1);
  assert.equal(jaccard(left, other), 0);
});

test("similarityThreshold tightens as the bucket shrinks", () => {
  assert.equal(similarityThreshold(0), 1);
  assert.equal(similarityThreshold(10), 0.3);
  assert.ok(similarityThreshold(2) > similarityThreshold(7));
});

test("parseJsonl keeps ids and fills missing ones", () => {
  const records = parseJsonl('{"id":"a","response":"one"}\n{"response":"two"}\n');
  assert.equal(records.length, 2);
  assert.equal(records[0].id, "a");
  assert.equal(records[1].id, "line-2");
});

test("parseJsonl reports the failing line", () => {
  assert.throws(
    () => parseJsonl('{"response":"ok"}\nnot json\n'),
    (error: unknown) => {
      assert.ok(error instanceof JsonlError);
      assert.equal(error.line, 2);
      return true;
    },
  );
});

test("parseJsonl rejects records without response text", () => {
  assert.throws(() => parseJsonl('{"id":"x"}\n'), /missing response text/);
});

test("dedupeRecords groups paraphrases and keeps distinct answers", () => {
  const records = parseJsonl([
    '{"id":"a","response":"The A record points to 192.0.2.10"}',
    '{"id":"b","response":"the a record points to 192.0.2.10!"}',
    '{"id":"c","response":"Add a CNAME for the mail host"}',
  ].join("\n"));
  const clusters = dedupeRecords(records, { bucket: 3 });
  assert.equal(clusters.length, 2);
  assert.equal(clusters[0].members.length, 2);
  assert.equal(clusters[0].representative.id, "a");
  assert.equal(summarize(records, clusters, 3).duplicates, 1);
});

test("bucket zero only merges exact normalized text", () => {
  const records = parseJsonl([
    '{"id":"a","response":"point the www host at the load balancer"}',
    '{"id":"b","response":"point the www host at the load balancer now"}',
  ].join("\n"));
  assert.equal(dedupeRecords(records, { bucket: 0 }).length, 2);
});

test("parseArgs reads bucket flags and positional files", () => {
  const options = parseArgs(["responses.jsonl", "--bucket=4", "--json"]);
  assert.equal(options.file, "responses.jsonl");
  assert.equal(options.bucket, 4);
  assert.equal(options.json, true);
  assert.equal(parseArgs(["--bucket", "2"]).bucket, 2);
});

test("parseArgs rejects out of range buckets", () => {
  assert.throws(() => parseArgs(["--bucket", "11"]), /integer from 0 to 10/);
  assert.throws(() => parseArgs(["--bucket", "two"]), /integer from 0 to 10/);
});

test("run prints stats for a jsonl file", () => {
  const dir = mkdtempSync(join(tmpdir(), "rdedupe-"));
  const file = join(dir, "responses.jsonl");
  writeFileSync(file, '{"id":"a","response":"ttl is 3600"}\n{"id":"b","response":"TTL is 3600."}\n');
  const lines: string[] = [];
  const code = run([file, "--stats"], (line) => lines.push(line));
  rmSync(dir, { recursive: true, force: true });
  assert.equal(code, 0);
  assert.equal(lines.length, 1);
  const stats = JSON.parse(lines[0]);
  assert.equal(stats.total, 2);
  assert.equal(stats.unique, 1);
  assert.equal(stats.duplicates, 1);
});
