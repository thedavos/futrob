import * as SecureStore from "expo-secure-store";
import { z } from "zod";
import {
  externalClubSchema,
  onboardingPathSchema,
  playerGameAccountInputSchema,
  type ExternalClubDto,
  type OnboardingPathDto,
  type PlayerGameAccountInputDto,
} from "@futrob/api-contracts";

const DRAFT_KEY = "futrob.onboarding.draft.v1";
const INVITATION_KEY = "futrob.onboarding.pending-invitation";
const draftSchema = z.object({
  version: z.literal(2),
  userId: z.string().min(1),
  path: onboardingPathSchema.nullable(),
  organizationName: z.string(),
  organizationTimeZone: z.string(),
  organizationAccountStep: z.boolean(),
  invitationToken: z.string(),
  gameAccount: playerGameAccountInputSchema.omit({ gameEdition: true }).partial(),
  club: externalClubSchema.nullable(),
});

export type OnboardingDraft = {
  path: OnboardingPathDto | null;
  organizationName: string;
  organizationTimeZone: string;
  organizationAccountStep: boolean;
  invitationToken: string;
  gameAccount: Partial<Omit<PlayerGameAccountInputDto, "gameEdition">>;
  club: ExternalClubDto | null;
};

export function emptyOnboardingDraft(): OnboardingDraft {
  let timeZone = "UTC";
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    // Hermes may not ship complete Intl data on every native build.
  }
  return {
    path: null,
    organizationName: "",
    organizationTimeZone: timeZone,
    organizationAccountStep: false,
    invitationToken: "",
    gameAccount: {},
    club: null,
  };
}

export async function loadOnboardingDraft(userId: string): Promise<OnboardingDraft> {
  const raw = await SecureStore.getItemAsync(DRAFT_KEY);
  if (!raw) return emptyOnboardingDraft();
  try {
    const parsed = draftSchema.safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.userId !== userId) return emptyOnboardingDraft();
    const {
      path,
      organizationName,
      organizationTimeZone,
      organizationAccountStep,
      invitationToken,
      gameAccount,
      club,
    } = parsed.data;
    return {
      path,
      organizationName,
      organizationTimeZone,
      organizationAccountStep,
      invitationToken,
      gameAccount,
      club,
    };
  } catch {
    return emptyOnboardingDraft();
  }
}

export async function saveOnboardingDraft(userId: string, draft: OnboardingDraft): Promise<void> {
  await SecureStore.setItemAsync(DRAFT_KEY, JSON.stringify({ version: 2, userId, ...draft }));
}

export async function clearOnboardingDraft(): Promise<void> {
  await SecureStore.deleteItemAsync(DRAFT_KEY);
}

const pendingInvitationSchema = z.object({
  token: z.string().min(1),
  mode: z.enum(["resume", "retry", "verify"]),
});
type PendingInvitation = z.infer<typeof pendingInvitationSchema>;

export async function savePendingInvitation(
  token: string,
  mode: PendingInvitation["mode"] = "resume",
): Promise<void> {
  await SecureStore.setItemAsync(INVITATION_KEY, JSON.stringify({ token: token.trim(), mode }));
}

export async function readPendingInvitation(): Promise<PendingInvitation | null> {
  const raw = await SecureStore.getItemAsync(INVITATION_KEY);
  if (!raw) return null;
  // Previous app versions stored the bare invitation code.
  if (!raw.startsWith("{")) return { token: raw, mode: "resume" };
  try {
    const parsed = pendingInvitationSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** A failed preview stays available to the player but cannot auto-redeem after onboarding. */
export async function peekPendingInvitation(
  scope: "any" | "resume" = "any",
): Promise<string | null> {
  const pending = await readPendingInvitation();
  if (!pending || (scope === "resume" && pending.mode !== "resume")) return null;
  return pending.token;
}

export async function retryPendingInvitation(): Promise<void> {
  const pending = await readPendingInvitation();
  if (pending && pending.mode !== "resume") await savePendingInvitation(pending.token);
}

export async function clearPendingInvitation(): Promise<void> {
  await SecureStore.deleteItemAsync(INVITATION_KEY);
}

const ROSTER_INVITATION_KEY = "futrob.pending-roster-invitation";

export async function pendingRosterInvitation(): Promise<string | null> {
  return SecureStore.getItemAsync(ROSTER_INVITATION_KEY);
}

export async function clearPendingRosterInvitation(): Promise<void> {
  await SecureStore.deleteItemAsync(ROSTER_INVITATION_KEY);
}

export async function savePendingRosterInvitation(token: string): Promise<void> {
  await SecureStore.setItemAsync(ROSTER_INVITATION_KEY, token);
}
