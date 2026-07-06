export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function tokenize(text: string): string[] {
  const normalized = normalize(text);
  if (normalized.length === 0) {
    return [];
  }
  return normalized.split(" ");
}

export function shingles(text: string, size: number = 2): string[] {
  const tokens = tokenize(text);
  if (tokens.length === 0) {
    return [];
  }
  if (tokens.length < size) {
    return tokens.slice();
  }
  const result: string[] = [];
  for (let index = 0; index + size <= tokens.length; index += 1) {
    result.push(tokens.slice(index, index + size).join(" "));
  }
  return result;
}

export function shingleSet(text: string, size: number = 2): Set<string> {
  return new Set(shingles(text, size));
}

export function jaccard(left: Set<string>, right: Set<string>): number {
  if (left.size === 0 && right.size === 0) {
    return 1;
  }
  let shared = 0;
  for (const item of left) {
    if (right.has(item)) {
      shared += 1;
    }
  }
  const union = left.size + right.size - shared;
  return union === 0 ? 0 : shared / union;
}
