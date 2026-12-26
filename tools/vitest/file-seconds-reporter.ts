import { writeFileSync } from "node:fs";
import path from "node:path";
import type { Reporter, TestModule, Vitest } from "vite-plus/test/node";

/** Writes how long each test file took, in the shape `weighted-shard-sequencer.ts` reads. */
export default class FileSecondsReporter implements Reporter {
  #root = process.cwd();

  onInit(vitest: Vitest): void {
    this.#root = vitest.config.root;
  }

  onTestRunEnd(modules: readonly TestModule[]): void {
    const seconds = modules.map((module): [string, number] => {
      const time = module.diagnostic();
      const total =
        time.environmentSetupDuration +
        time.prepareDuration +
        time.setupDuration +
        time.collectDuration +
        time.duration;
      const file = path.relative(this.#root, module.moduleId).replaceAll("\\", "/");
      return [`${module.project.name}:${file}`, Math.round(total / 100) / 10];
    });
    seconds.sort(([a], [b]) => (a < b ? -1 : 1));
    writeFileSync(
      process.env.FILE_SECONDS_PATH ?? "file-seconds.json",
      `${JSON.stringify(Object.fromEntries(seconds), null, 2)}\n`,
    );
  }
}
