import path from "node:path";
import { BaseSequencer, type TestSpecification } from "vite-plus/test/node";
import fileSeconds from "./file-seconds.json" with { type: "json" };

/** Weight of a file that has no recorded time yet, close to the median file. */
const UNRECORDED_SECONDS = 1.5;

/**
 * Projects with a later `sequence.groupOrder` run after every other file, alone on the machine.
 * One second of theirs costs a second of every core of the runner (4 on `ubuntu-latest`).
 */
const EXCLUSIVE_FILE_COST = 4;

const recordedSeconds = new Map<string, number>(Object.entries(fileSeconds));

/**
 * Splits `--shard` runs by recorded time instead of by file count.
 *
 * Every shard computes the whole split from the same committed file, so each test file lands in
 * exactly one shard whatever the recorded times say. Stale or missing times only unbalance it.
 * Refresh: copy the `test-file-seconds` artifact of a green CI run over `file-seconds.json`.
 */
export class WeightedShardSequencer extends BaseSequencer {
  override async shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const { shard, root } = this.ctx.config;
    if (!shard) return files;

    const weighted = files
      .map((spec) => {
        const key = `${spec.project.name}:${path.relative(root, spec.moduleId).replaceAll("\\", "/")}`;
        const seconds = recordedSeconds.get(key) ?? UNRECORDED_SECONDS;
        const exclusive = spec.project.config.sequence.groupOrder > 0;
        return { key, spec, cost: exclusive ? seconds * EXCLUSIVE_FILE_COST : seconds };
      })
      .sort((a, b) => b.cost - a.cost || (a.key < b.key ? -1 : 1));

    const loads = Array.from({ length: shard.count }, () => 0);
    const own: TestSpecification[] = [];
    for (const { spec, cost } of weighted) {
      const lightest = loads.indexOf(Math.min(...loads));
      loads[lightest] = (loads[lightest] ?? 0) + cost;
      if (lightest === shard.index - 1) own.push(spec);
    }
    return own;
  }
}
