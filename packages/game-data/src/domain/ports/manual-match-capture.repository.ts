import type { EncounterId, OrganizationId } from "@futrob/shared-kernel";
import type { ManualMatchCapture } from "../entities/manual-match-capture.ts";

/** Append-only store of what people captured by hand. */
export interface ManualMatchCaptureRepository {
  addMany(captures: readonly ManualMatchCapture[]): Promise<void>;
  /** Newest first, then by slot. */
  listByEncounter(
    organizationId: OrganizationId,
    encounterId: EncounterId,
  ): Promise<readonly ManualMatchCapture[]>;
  findById(
    organizationId: OrganizationId,
    encounterId: EncounterId,
    id: string,
  ): Promise<ManualMatchCapture | null>;
}
