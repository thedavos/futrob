import type { OrganizationLogoDto } from "@futrob/api-contracts";

export const LOGO_ACCEPT = "image/png,image/jpeg,image/webp";
export const MAX_LOGO_BYTES = 2 * 1024 * 1024;

const ACCEPTED_TYPES: ReadonlySet<string> = new Set(["image/png", "image/jpeg", "image/webp"]);

/** Public URL of an uploaded logo; the monogram has no image. */
export function organizationLogoUrl(logo: OrganizationLogoDto): string | null {
  return logo.kind === "upload" ? `/media/${logo.key}` : null;
}

export { initialsFromName as organizationMonogram } from "@/shared/presentation/initials-from-name.ts";

export type LogoFileProblem = "invalidType" | "tooLarge";

/** The Worker sniffs the real type again; this only spares the user a doomed upload. */
export function logoFileProblem(file: {
  readonly type: string;
  readonly size: number;
}): LogoFileProblem | null {
  if (!ACCEPTED_TYPES.has(file.type)) return "invalidType";
  if (file.size > MAX_LOGO_BYTES) return "tooLarge";
  return null;
}
