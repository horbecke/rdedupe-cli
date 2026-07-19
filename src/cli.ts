import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import {
  MAX_BUCKET,
  MIN_BUCKET,
  dedupeRecords,
  parseJsonl,
  summarize,
} from "./dedupe.ts";
import type { Cluster, DedupeSummary } from "./dedupe.ts";

export interface CliOptions {
  file: string;
  bucket: number;
  json: boolean;
  stats: boolean;
  help: boolean;
}

export const USAGE = [
  "Usage: rdedupe <responses.jsonl> [options]",
  "",
  "Options:",
  "  --bucket <0-10>  similarity strictness, default 3",
  "  --stats          print totals instead of clusters",
  "  --json           print one JSON object per cluster",
  "  -h, --help       show this message",
  "",
  "Use - as the file name to read from stdin.",
].join("\n");

function readBucket(raw: string): number {
  const value = Number(raw);
  if (!Number.isInteger(value) || value < MIN_BUCKET || value > MAX_BUCKET) {
    throw new Error(`bucket must be an integer from ${MIN_BUCKET} to ${MAX_BUCKET}, got "${raw}"`);
  }
  return value;
}

export function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = { file: "-", bucket: 3, json: false, stats: false, help: false };
  const positional: string[] = [];

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "-h" || arg === "--help") {
      options.help = true;
    } else if (arg === "--json") {
      options.json = true;
    } else if (arg === "--stats") {
      options.stats = true;
    } else if (arg === "--bucket") {
      const value = argv[index + 1];
      if (value === undefined) {
        throw new Error("--bucket needs a value");
      }
      options.bucket = readBucket(value);
      index += 1;
    } else if (arg.startsWith("--bucket=")) {
      options.bucket = readBucket(arg.slice("--bucket=".length));
    } else if (arg.startsWith("-") && arg !== "-") {
      throw new Error(`unknown option "${arg}"`);
    } else {
      positional.push(arg);
    }
  }

  if (positional.length > 1) {
    throw new Error("expected at most one input file");
  }
  if (positional.length === 1) {
    options.file = positional[0];
  }
  return options;
}

function readInput(file: string): string {
  if (file === "-") {
    return readFileSync(0, "utf8");
  }
  return readFileSync(file, "utf8");
}

export function formatCluster(cluster: Cluster): string {
  const ids = cluster.members.map((member) => member.id).join(", ");
  return `[${cluster.members.length}] ${cluster.representative.id} (min similarity ${cluster.score.toFixed(2)}): ${ids}`;
}

export function run(argv: string[], write: (line: string) => void): number {
  let options: CliOptions;
  try {
    options = parseArgs(argv);
  } catch (error) {
    write(`error: ${(error as Error).message}`);
    write(USAGE);
    return 2;
  }

  if (options.help) {
    write(USAGE);
    return 0;
  }

  let text: string;
  try {
    text = readInput(options.file);
  } catch (error) {
    write(`error: cannot read ${options.file}: ${(error as Error).message}`);
    return 2;
  }

  let clusters: Cluster[] = [];
  let summary: DedupeSummary = { total: 0, unique: 0, duplicates: 0, threshold: 0 };
  try {
    const records = parseJsonl(text);
    clusters = dedupeRecords(records, { bucket: options.bucket });
    summary = summarize(records, clusters, options.bucket);
  } catch (error) {
    write(`error: ${(error as Error).message}`);
    return 1;
  }

  if (options.stats) {
    write(JSON.stringify(summary));
    return 0;
  }

  for (const cluster of clusters) {
    if (options.json) {
      write(JSON.stringify({
        representative: cluster.representative.id,
        size: cluster.members.length,
        members: cluster.members.map((member) => member.id),
        score: Number(cluster.score.toFixed(4)),
      }));
    } else {
      write(formatCluster(cluster));
    }
  }
  return 0;
}

const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) {
  process.exitCode = run(process.argv.slice(2), (line) => {
    console.log(line);
  });
}
