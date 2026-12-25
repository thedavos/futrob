import { err, ok, type EncounterId, type OrganizationId, type Result } from "@futrob/shared-kernel";
import {
  EncounterResultSourceNotManual,
  ManualCaptureEncounterNotFound,
  ManualCaptureForbidden,
  type ManualCaptureAccessError,
} from "../domain/errors/manual-capture.errors.ts";
import type {
  ManualCaptureEncounter,
  ManualCaptureEncounterReader,
} from "../domain/ports/manual-capture-context.port.ts";

/** Access is decided first, so an outsider never learns how the competition works. */
export async function accessManualCaptures(
  encounters: ManualCaptureEncounterReader,
  input: { readonly organizationId: OrganizationId; readonly encounterId: EncounterId },
  isAllowed: (encounter: ManualCaptureEncounter) => Promise<boolean>,
): Promise<Result<ManualCaptureEncounter, ManualCaptureAccessError>> {
  const encounter = await encounters.read(input.organizationId, input.encounterId);
  if (!encounter) {
    return err(
      new ManualCaptureEncounterNotFound({
        code: "game_data.manual_capture_encounter_not_found",
        message: "Encounter not found",
      }),
    );
  }
  if (!(await isAllowed(encounter))) {
    return err(
      new ManualCaptureForbidden({
        code: "game_data.manual_capture_forbidden",
        message: "The actor cannot capture results for this Team and Encounter",
      }),
    );
  }
  if (!encounter.resultSourceIsManual) {
    return err(
      new EncounterResultSourceNotManual({
        code: "game_data.encounter_result_source_not_manual",
        message: "The competition takes its results from EA, so nobody can type them in",
      }),
    );
  }
  return ok(encounter);
}
