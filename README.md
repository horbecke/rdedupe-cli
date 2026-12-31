# rdedupe-cli

Deduplicate model responses by normalized similarity buckets. Each JSONL line needs a `response` field; near-identical answers collapse into one cluster and the first record seen becomes the representative.

## Usage

node --experimental-strip-types src/cli.ts responses.jsonl --bucket 3

Bucket 0 only merges exact normalized matches, and 10 is the loosest setting. `--stats` prints totals instead of clusters, and `--json` emits one JSON line per cluster.

Pass `-` as the file name to read responses from stdin.

## Tests

npm test
