import { jaccard, shingleSet } from "./normalize.ts";

export interface ResponseRecord {
  id: string;
  response: string;
  model?: string;
  prompt?: string;
}

export interface Cluster {
  representative: ResponseRecord;
  members: ResponseRecord[];
  score: number;
}

export interface DedupeOptions {
  bucket: number;
  shingleSize?: number;
}

export interface DedupeSummary {
  total: number;
  unique: number;
  duplicates: number;
  threshold: number;
}

export const MIN_BUCKET = 0;
export const MAX_BUCKET = 10;
export const FLOOR_THRESHOLD = 0.3;

export class JsonlError extends Error {
  readonly line: number;

  constructor(line: number, message: string) {
    super(`line ${line}: ${message}`);
    this.name = "JsonlError";
    this.line = line;
  }
}

export function parseJsonl(text: string): ResponseRecord[] {
  const records: ResponseRecord[] = [];
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (line.length === 0) {
      continue;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      throw new JsonlError(index + 1, "invalid JSON");
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new JsonlError(index + 1, "expected a JSON object");
    }
    const value = parsed as Record<string, unknown>;
    const response = value.response;
    if (typeof response !== "string" || response.trim().length === 0) {
      throw new JsonlError(index + 1, "missing response text");
    }
    const rawId = value.id;
    const id = typeof rawId === "string" && rawId.length > 0 ? rawId : `line-${index + 1}`;
    const record: ResponseRecord = { id, response };
    if (typeof value.model === "string") {
      record.model = value.model;
    }
    if (typeof value.prompt === "string") {
      record.prompt = value.prompt;
    }
    records.push(record);
  }
  return records;
}

export function clampBucket(bucket: number): number {
  if (!Number.isFinite(bucket)) {
    throw new RangeError("bucket must be a finite number");
  }
  const rounded = Math.round(bucket);
  return Math.min(MAX_BUCKET, Math.max(MIN_BUCKET, rounded));
}

export function similarityThreshold(bucket: number): number {
  const clamped = clampBucket(bucket);
  return Math.max(FLOOR_THRESHOLD, 1 - clamped * 0.07);
}

export function dedupeRecords(records: ResponseRecord[], options: DedupeOptions): Cluster[] {
  const shingleSize = options.shingleSize ?? 2;
  const threshold = similarityThreshold(options.bucket);
  const clusters: Cluster[] = [];
  const sets: Set<string>[] = [];

  for (const record of records) {
    const set = shingleSet(record.response, shingleSize);
    let bestIndex = -1;
    let bestScore = 0;
    for (let index = 0; index < sets.length; index += 1) {
      const score = jaccard(set, sets[index]);
      if (score >= threshold && score > bestScore) {
        bestScore = score;
        bestIndex = index;
      }
    }
    if (bestIndex === -1) {
      clusters.push({ representative: record, members: [record], score: 1 });
      sets.push(set);
    } else {
      const cluster = clusters[bestIndex];
      cluster.members.push(record);
      cluster.score = Math.min(cluster.score, bestScore);
    }
  }
  return clusters;
}

export function summarize(records: ResponseRecord[], clusters: Cluster[], bucket: number): DedupeSummary {
  const unique = clusters.length;
  return {
    total: records.length,
    unique,
    duplicates: records.length - unique,
    threshold: Number(similarityThreshold(bucket).toFixed(4)),
  };
}
