import type { CompetitionCover, CompetitionCoverPreset } from "@futrob/competitions";
import type { PublicImage } from "../domain/entities/public-competition.ts";
import { publicMediaVersion } from "../domain/policies/public-media-version.ts";

/** A preset is published by name; an upload only by a version of its key, never the key. */
export function publicCover(cover: CompetitionCover): {
  readonly coverPreset: CompetitionCoverPreset | null;
  readonly coverImage: PublicImage | null;
} {
  return cover.kind === "preset"
    ? { coverPreset: cover.preset, coverImage: null }
    : { coverPreset: null, coverImage: { version: publicMediaVersion(cover.key) } };
}
