import path from "node:path";
import { BaseSequencer, type TestSpecification } from "vite-plus/test/node";
import fileSeconds from "./file-seconds.json" with { type: "json" };

/** Weight of a file that has no recorded time yet, close to the median file. */
const UNRECORDED_SECONDS = 1.5;

/** Times are recorded to 0.1 s, so the fastest files read 0. The split needs every file to weigh. */
const MIN_SECONDS = 0.1;

/**
 * Projects with a later `sequence.groupOrder` run after every other file, alone on the machine.
 * A shard gets through about 3 s of recorded file time per second on the 4-core `ubuntu-latest`;
 * 4 leaves slack, because nothing can absorb a slow machine while one file runs by itself.
 */
const EXCLUSIVE_FILE_COST = 4;

const recordedSeconds = new Map<string, number>(Object.entries(fileSeconds));

/**
 * Splits `--shard` runs by recorded time instead of by file count.
 *
 * Files are laid end to end, project by project and folder by folder, and the line is cut into
 * equal stretches of time. Keeping neighbours together matters: each project a shard touches costs
 * it 10 to 30 s to start, and files of one folder share the modules they transform.
 *
 * Every shard computes the whole split from the same committed file, so each test file lands in
 * exactly one shard whatever the recorded times say. Stale or missing times only unbalance it.
 * Refresh: copy the `test-file-seconds` artifact of a green CI run over `file-seconds.json`.
 */
export class WeightedShardSequencer extends BaseSequencer {
  override async shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const { shard, root } = this.ctx.config;
    if (!shard) return files;

    const line = files
      .map((spec) => {
        const file = path.relative(root, spec.moduleId).replaceAll("\\", "/");
        const key = `${spec.project.name}:${file}`;
        const seconds = Math.max(recordedSeconds.get(key) ?? UNRECORDED_SECONDS, MIN_SECONDS);
        const exclusive = spec.project.config.sequence.groupOrder > 0;
        return { key, spec, cost: exclusive ? seconds * EXCLUSIVE_FILE_COST : seconds };
      })
      .sort((a, b) => (a.key < b.key ? -1 : 1));

    const stretch = line.reduce((sum, { cost }) => sum + cost, 0) / shard.count;
    let start = 0;
    return line
      .filter(({ cost }) => {
        const middle = start + cost / 2;
        start += cost;
        return Math.min(Math.floor(middle / stretch), shard.count - 1) === shard.index - 1;
      })
      .map(({ spec }) => spec);
  }
}
