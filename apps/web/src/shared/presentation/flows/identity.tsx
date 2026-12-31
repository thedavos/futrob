import { z } from "zod";
import { useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { applyStyles, Caption, PageHeaderTitle } from "@futrob/ui";
import { AuthResumeContext } from "@/modules/identity/presentation/auth-resume.tsx";
import { LoginForm } from "@/modules/identity/presentation/login-form.tsx";
import { SignupForm } from "@/modules/identity/presentation/signup-form.tsx";
import {
  ForgotPasswordForm,
  ResetPasswordForm,
} from "@/modules/identity/presentation/password-reset-forms.tsx";
import { PublicAccountDeletionPage } from "@/modules/identity/presentation/public-account-deletion-page.tsx";
import { SettingsDialog } from "@/modules/identity/presentation/account/settings-dialog.tsx";
import { EmailUnsubscribePage } from "@/modules/notifications/presentation/email-unsubscribe-page.tsx";
import {
  createFakeOnboardingGateway,
  STORY_EXTERNAL_CLUBS,
} from "@/modules/identity/presentation/onboarding/onboarding-story-router.tsx";
import { OnboardingFlowProvider } from "@/modules/identity/presentation/onboarding/onboarding-flow.tsx";
import {
  onboardingHandoffFromSearch,
  onboardingHandoffSearchSchema,
  type ResolvedOnboardingHandoff,
} from "@/modules/identity/presentation/onboarding/onboarding-handoff.ts";
import { IntentChoiceStep } from "@/modules/identity/presentation/onboarding/steps/intention-step.tsx";
import { GameAccountStep } from "@/modules/identity/presentation/onboarding/steps/game-account-step.tsx";
import { ClubStep } from "@/modules/identity/presentation/onboarding/steps/club-step.tsx";
import { InvitationStep } from "@/modules/identity/presentation/onboarding/steps/invitation-step.tsx";
import { OrganizationStep } from "@/modules/identity/presentation/onboarding/steps/organization-step.tsx";
import { OnboardingReview } from "@/modules/identity/presentation/onboarding/steps/review-step.tsx";
import {
  configureOrganizationsStory,
  STORY_ORGANIZATION_PROFILE,
} from "@/modules/organizations/presentation/organizations-story-client.ts";
import { configurePlayerStory } from "@/modules/teams/presentation/player-story-client.ts";
import {
  playerProfileFixture,
  playerGameAccountFixture,
  playerExternalClubFixture,
} from "@/modules/teams/presentation/player-story-fixtures.ts";
import type { GetMyPlayerProfileResponse } from "@futrob/api-contracts";
import { queryKeys } from "../query/query-keys.ts";
import { useI18n } from "../i18n/i18n-provider.tsx";
import { scheduled } from "./flow-api.ts";
import { profiles, useFlow } from "./session.tsx";
import { Action, Panel, styles } from "./controls.tsx";

const clubs = STORY_EXTERNAL_CLUBS.map((club) => ({ ...club, imageUrl: null }));
function initialHandoff(
  search: z.output<typeof onboardingHandoffSearchSchema>,
): ResolvedOnboardingHandoff | null {
  const request = onboardingHandoffFromSearch(search);
  if (request?.kind === "club")
    return {
      kind: "club",
      club: clubs.find((c) => c.externalClubId === request.locator.externalClubId) ?? null,
    };
  if (request?.kind === "competition")
    return {
      ...request,
      club: clubs.find((c) => c.externalClubId === request.club?.externalClubId) ?? null,
    };
  return request;
}
export function Onboarding({ path }: { path: string }) {
  const { update } = useFlow();
  const search = useLocation({ select: (location) => location.search });
  const [handoff] = useState(() => initialHandoff(onboardingHandoffSearchSchema.parse(search)));
  const [gateway] = useState(() => {
    const fake = createFakeOnboardingGateway({ clubs });
    const create = fake.createOrganization.bind(fake);
    const complete = fake.completePlayer.bind(fake);
    fake.createOrganization = async (input) => {
      const org = await create(input);
      configureOrganizationsStory({ profile: { ...STORY_ORGANIZATION_PROFILE, name: org.name } });
      update(
        { activeProfile: "Organizer", organization: org.name, name: "", stage: "new" },
        "Organización creada · " + org.name,
      );
      return org;
    };
    fake.completePlayer = async (input) => {
      const club = clubs.find((c) => c.externalClubId === input.externalClub?.externalClubId);
      configurePlayerStory({
        profile: playerProfileFixture({
          gameAccounts: input.gameAccount ? [playerGameAccountFixture(input.gameAccount)] : [],
          externalClubs: club
            ? [playerExternalClubFixture({ ...club, externalClubName: club.name })]
            : [],
        }),
      });
      update(
        {
          activeProfile: "Player",
          player: input.gameAccount?.identifier ?? "",
          club: club?.name ?? "",
        },
        "Perfil creado",
      );
      return complete(input);
    };
    return fake;
  });
  return (
    <OnboardingFlowProvider
      gateway={gateway}
      handoff={handoff}
      initialStatus={gateway.initialStatus}
    >
      {path === "/onboarding/organization" ? (
        <OrganizationStep />
      ) : path === "/onboarding/game-account" ? (
        <GameAccountStep />
      ) : path === "/onboarding/club" ? (
        <ClubStep />
      ) : path === "/onboarding/invitation" ? (
        <InvitationStep />
      ) : path === "/onboarding/review" ? (
        <OnboardingReview />
      ) : (
        <IntentChoiceStep />
      )}
    </OnboardingFlowProvider>
  );
}

export function Auth({ path }: { path: string }) {
  const { profile, go } = useFlow();
  const { t } = useI18n();
  const redirect = useLocation({ select: (location) => location.search.redirectTo });
  const redirectTo = z.string().startsWith("/onboarding/").safeParse(redirect).data;
  const landing =
    profile === "Organizer" ? "/onboarding/organization?intent=organizer" : "/onboarding/intention";
  return (
    <AuthResumeContext
      value={{
        redirectTo,
        authenticate: (attempt) => attempt(),
        afterAuthenticated: async (kind) =>
          go(
            redirectTo ??
              (kind === "signup"
                ? landing
                : profile === "Spectator"
                  ? "/player"
                  : profiles[profile].home),
            profile === "Spectator" ? { activeProfile: "Player" } : undefined,
          ),
      }}
    >
      <div {...applyStyles(styles.auth)}>
        <PageHeaderTitle>
          {path === "/signup"
            ? t("auth.signup.title")
            : path === "/forgot-password"
              ? t("auth.forgotPassword.title")
              : path === "/reset-password"
                ? t("auth.resetPassword.title")
                : t("auth.login.title")}
        </PageHeaderTitle>
        <Caption>
          Usa datos ficticios. El correo y la contraseña se quedan en esta demostración.
        </Caption>
        {path === "/signup" ? (
          <SignupForm />
        ) : path === "/forgot-password" ? (
          <>
            <ForgotPasswordForm />
            <Action secondary onClick={() => go("/reset-password")}>
              Abrir enlace del correo de prueba
            </Action>
          </>
        ) : path === "/reset-password" ? (
          <ResetPasswordForm invalid={false} token="demo" />
        ) : (
          <LoginForm />
        )}
      </div>
    </AuthResumeContext>
  );
}

export function Account({ path }: { path: string }) {
  const { league: l, go, update } = useFlow();
  const client = useQueryClient();
  const [sent, setSent] = useState(false);

  if (path === "/email/unsubscribe")
    return (
      <EmailUnsubscribePage
        token="demo"
        unsubscribe={async () => {
          update({ email: false });
          client.setQueryData(queryKeys.notifications.emailPreferences(), {
            locale: "es",
            nonCriticalEmail: false,
          });
          return { nonCriticalEmail: false };
        }}
      />
    );
  if (path.startsWith("/account/delete"))
    return (
      <>
        <PublicAccountDeletionPage
          token={path.endsWith("/confirm") ? "demo" : null}
          client={{
            initiate: async () => {
              setSent(true);
              return { accepted: true };
            },
            confirm: async () => {
              update({ deletion: true });
              return { ...scheduled, blockers: [] };
            },
          }}
        />
        {sent && path === "/account/delete" && (
          <Action onClick={() => go("/account/delete/confirm")}>
            Abrir enlace de eliminación del correo de prueba
          </Action>
        )}
        {l.deletion && <Action onClick={() => go("/restore")}>Volver a iniciar sesión</Action>}
      </>
    );
  if (path === "/restore")
    return (
      <Panel title="Eliminación programada">
        <Action
          onClick={() => {
            client.setQueryData(queryKeys.identity.accountDeletion(), {
              deletion: { status: "active" },
              blockers: [],
            });
            go("/player", { deletion: false }, "Eliminación cancelada");
          }}
        >
          Cancelar eliminación
        </Action>
      </Panel>
    );
  const session = {
    id: "desktop",
    token: "demo-desktop",
    createdAt: "2026-11-01T10:00:00.000Z",
    updatedAt: "2026-11-09T10:00:00.000Z",
    expiresAt: "2027-12-01T10:00:00.000Z",
    userAgent: "Mozilla/5.0 (Macintosh) Chrome/130.0.0.0",
  };
  const email = "alex@example.test";
  const data = client.getQueryData<GetMyPlayerProfileResponse>(queryKeys.players.me());
  return (
    <SettingsDialog
      open
      contextLabel="Espacio personal"
      initialSection={path === "/player/profile" ? "profile" : "preferences"}
      onOpenChange={(open) => {
        if (!open) go("/player");
      }}
      profile={{
        identity: {
          status: "ready",
          user: { name: l.player || "Alex", email },
          save: async (player) => update({ player }),
        },
        accounts: {
          status: "ready",
          items:
            data?.gameAccounts ??
            (l.player ? [playerGameAccountFixture({ identifier: l.player })] : []),
        },
      }}
      auth={{
        getSession: async () => ({ data: { session, user: { email } }, error: null }),
        listSessions: async () => ({
          data: l.phone
            ? [session, { ...session, id: "phone", token: "demo-phone", userAgent: "okhttp/4" }]
            : [session],
          error: null,
        }),
        revokeSession: async () => {
          update({ phone: false });
          return { error: null };
        },
        revokeOtherSessions: async () => {
          update({ phone: false });
          return { error: null };
        },
        changeEmail: async () => ({ error: null }),
        changePassword: async () => ({ error: null }),
        signOut: async () => go("/restore", { deletion: true }),
      }}
    />
  );
}
