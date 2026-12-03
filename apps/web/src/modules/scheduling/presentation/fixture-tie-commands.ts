import type { ResolveFixtureTieRequest } from "@futrob/api-contracts";
import type { FutrobApiError } from "@futrob/sdk";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { swissCommandRecovery, type SwissCommandRecovery } from "./swiss-fixture-commands.ts";

export type FixtureTieCommands = {
  /** Chooses, changes or clears (`teamId: null`) the Team of a tied place (#357). */
  readonly resolve: (
    fixturePlanId: string,
    encounterId: string,
    body: ResolveFixtureTieRequest,
  ) => Promise<void>;
};

const closing = (key: ParameterlessMessageKey): SwissCommandRecovery => ({
  draft: "close",
  uncertain: false,
  field: null,
  message: { key },
});

/** Failures only a tie decision has. The rest read like any other fixture command. */
const rules = new Map<string, SwissCommandRecovery>([
  ["scheduling.fixture_tie_not_pending", closing("fixture.tie.recovery.notPending")],
  ["scheduling.fixture_tie_not_decided", closing("fixture.tie.recovery.notDecided")],
  ["scheduling.advancement_not_reversible", closing("fixture.tie.recovery.locked")],
  [
    "scheduling.fixture_tie_candidate_invalid",
    {
      draft: "keep",
      uncertain: false,
      field: "team",
      message: { key: "fixture.tie.recovery.candidate" },
    },
  ],
]);

/** `null` stands for a failure with no API answer, such as a dropped connection. */
export function fixtureTieRecovery(error: FutrobApiError | null): SwissCommandRecovery {
  const rule = error && error.status < 500 ? rules.get(error.code) : undefined;
  return rule ?? swissCommandRecovery(error, "close");
}
