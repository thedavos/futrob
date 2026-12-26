import { Cause, Effect, Exit } from "effect";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { UsageError } from "../lib/errors.ts";
import { compCreate } from "./competition-create.ts";

afterEach(() => vi.unstubAllGlobals());

it.each([
  ["at the end", ["--result-source"]],
  ["before another flag", ["--result-source", "--manual-player-stats"]],
  ["with an empty value", ["--result-source="]],
])("rejects --result-source %s before contacting the API", async (_case, flags) => {
  const fetch = vi.fn(async () => Response.json({}));
  vi.stubGlobal("fetch", fetch);

  const outcome = await Effect.runPromiseExit(compCreate(["org-1", "Liga", ...flags]));

  expect(Exit.isFailure(outcome) && Cause.findErrorOption(outcome.cause)).toMatchObject({
    value: expect.any(UsageError),
  });
  expect(fetch).not.toHaveBeenCalled();
});
