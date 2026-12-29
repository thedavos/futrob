import { SelectionMark } from "@/modules/navigation/club-choices";
import { PlatformPicker } from "./platform-picker";
import { ClubMark } from "@/ui/player-art";
import { useState } from "react";
import { clubPlatformLabel, playerSpaceCopy } from "@/modules/player-space/player-space-copy";
import { Pressable, View } from "react-native";
import {
  CLUB_SEARCH_QUERY_MAX_LENGTH,
  type ExternalClubDto,
  type OnboardingStepDto,
} from "@futrob/api-contracts";
import { EmailVerificationNotice } from "@/modules/account/email-verification-notice";
import { theme } from "@/theme/theme";
import { Button, Icon, List, ListItem, Input, Text } from "@/ui";
import type { NativeOnboardingFlow } from "./onboarding-flow.ts";
import { missingRequiredStep, stepsForPath } from "./onboarding-flow.ts";
import type { MobileCopyKey, MobileLanguage } from "./mobile-copy.ts";

type Props = {
  flow: NativeOnboardingFlow;
  step: OnboardingStepDto;
  t: (key: MobileCopyKey) => string;
  language: MobileLanguage;
  busy: boolean;
  clubQuery: string;
  setClubQuery: (value: string) => void;
  clubs: readonly ExternalClubDto[];
  setClubs: (clubs: readonly ExternalClubDto[]) => void;
  change: (patch: Parameters<NativeOnboardingFlow["update"]>[0]) => Promise<void>;
  run: (operation: () => Promise<void>) => Promise<void>;

  goTo: (step: OnboardingStepDto) => Promise<void>;
  refresh: () => void;
};

const editTitleKey = {
  intention: "intention",
  organization: "organization",
  invitation: "invitation",
  "game-account": "account",
  club: "club",
  review: "review",
} as const satisfies Record<OnboardingStepDto, MobileCopyKey>;

export function OnboardingFields({
  flow,
  step,
  t,
  language,
  busy,
  clubQuery,
  setClubQuery,
  clubs,
  setClubs,
  change,
  run,

  goTo,
  refresh,
}: Props) {
  const draft = flow.draft;
  const { platforms, explore } = playerSpaceCopy(language);
  const [searched, setSearched] = useState<string>();
  function updateClubQuery(value: string) {
    setClubQuery(value);
    setSearched(undefined);
    setClubs([]);
  }
  switch (step) {
    case "intention":
      return (
        <View style={{ gap: theme.spacing[3] }}>
          {(["player", "invitation"] as const).map((path) => (
            <Button
              key={path}
              label={t(path === "player" ? "playerPath" : "invitationPath")}
              loading={busy}
              variant={path === draft.path ? "primary" : "outline"}
              onPress={() =>
                void run(async () => {
                  await change({ path });
                  await goTo(stepsForPath(path)[1]);
                })
              }
            />
          ))}
        </View>
      );
    case "organization":
      return (
        <Input
          label={t("orgName")}
          value={draft.organizationName}
          maxLength={120}
          onChangeText={(organizationName) => void change({ organizationName })}
        />
      );
    case "invitation":
      return (
        <View style={{ gap: theme.spacing[3] }}>
          <EmailVerificationNotice hint={t("verifyInvitation")} />
          <Input
            label={t("invitationToken")}
            value={draft.invitationToken}
            autoCapitalize="none"
            onChangeText={(invitationToken) => void change({ invitationToken })}
          />
          <Button
            variant="outline"
            label={t("inspect")}
            loading={busy}
            onPress={() =>
              void run(async () => {
                await flow.inspectInvitation();
                refresh();
              })
            }
          />
          {flow.preview ? (
            <Text role="body">
              {flow.preview.organizationName} · {flow.preview.competitionName} ·{" "}
              {flow.preview.competitionRole}\n{t("expires")}:{" "}
              {new Date(flow.preview.expiresAt).toLocaleDateString(language)}
            </Text>
          ) : null}
        </View>
      );
    case "game-account":
      return (
        <View style={{ gap: theme.spacing[5] }}>
          <Text role="description" color="muted-foreground">
            {language === "es"
              ? "Usamos tu ID para encontrar los partidos en los que jugaste con tu club."
              : "We use your ID to find matches you played with your club."}
          </Text>
          <PlatformPicker
            language={language}
            label={t("platform")}
            platform={draft.gameAccount.platform}
            onSelect={(platform) => void change({ gameAccount: { platform } })}
          />
          <Input
            icon="id"
            label={t("identifier")}
            value={draft.gameAccount.identifier ?? ""}
            onChangeText={(identifier) => void change({ gameAccount: { identifier } })}
            autoCapitalize="none"
          />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Icon name="shield" />
            <Text role="small" style={{ flex: 1 }} color="muted-foreground">
              {language === "es"
                ? "Solo necesitamos tu identificador. Nunca te pediremos la contraseña de EA."
                : "We only need your ID. We will never ask for your EA password."}
            </Text>
          </View>
        </View>
      );
    case "club":
      return (
        <View style={{ gap: theme.spacing[5] }}>
          <Text role="description" color="muted-foreground">
            {language === "es"
              ? "Busca el nombre que aparece en FC Clubs."
              : "Search for the name shown in FC Clubs."}
          </Text>
          <Input
            trailing={
              clubQuery ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={explore.clear}
                  disabled={busy}
                  hitSlop={12}
                  onPress={() => updateClubQuery("")}
                >
                  <Icon name="close" size={20} />
                </Pressable>
              ) : null
            }
            icon="search"
            label={t("clubSearch")}
            value={clubQuery}
            maxLength={CLUB_SEARCH_QUERY_MAX_LENGTH}
            onChangeText={updateClubQuery}
          />
          {searched !== clubQuery ? (
            <Button
              variant="outline"
              label={t("search")}
              loading={busy}
              onPress={() =>
                void run(async () => {
                  setClubs(await flow.searchClubs(clubQuery));
                  setSearched(clubQuery);
                })
              }
            />
          ) : null}
          {searched === clubQuery && clubs.length === 0 && clubQuery ? (
            <Text role="caption" color="muted-foreground">
              {t("noClubs")}
            </Text>
          ) : null}
          {searched === clubQuery && (
            <List>
              {clubs.map((club) => (
                <ListItem
                  key={club.externalClubId}
                  title={club.name}
                  accessibilityLabel={club.name + " · " + t("selectClub")}
                  tabular
                  leading={<ClubMark club={club} size={club.imageUrl ? 38 : 40} />}
                  description={
                    clubPlatformLabel(club.platform, platforms) + " · ID " + club.externalClubId
                  }
                  selected={draft.club?.externalClubId === club.externalClubId}
                  trailing={
                    <SelectionMark active={draft.club?.externalClubId === club.externalClubId} />
                  }
                  onPress={() => void change({ club })}
                />
              ))}
            </List>
          )}
          {draft.club && searched !== clubQuery ? (
            <Button
              variant="ghost"
              label={t("removeClub")}
              onPress={() => void change({ club: null })}
            />
          ) : null}
          {clubs.length ? (
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Icon name="info" size={18} />
              <Text role="hint" style={{ flex: 1 }} color="muted-foreground">
                {language === "es"
                  ? "Si juegas en varios clubes, puedes añadir los demás desde tu perfil."
                  : "Add other clubs from your profile."}
              </Text>
            </View>
          ) : null}
        </View>
      );
    case "review":
      if (draft.path === "player")
        return (
          <View style={{ gap: theme.spacing[5] }}>
            <Text role="description" color="muted-foreground">
              {language === "es"
                ? `Así identificaremos tus actuaciones en los partidos${draft.club ? " de " + draft.club.name : ""}.`
                : "We'll use these details to find your appearances."}
            </Text>
            <List>
              {(["game-account", "club"] as const).map((id) => (
                <ListItem
                  key={id}
                  tabular
                  title={
                    (id === "club" ? draft.club?.name : draft.gameAccount.identifier) ||
                    t(editTitleKey[id])
                  }
                  description={
                    id === "club"
                      ? draft.club
                        ? "ID " + draft.club.externalClubId
                        : undefined
                      : draft.gameAccount.platform && platforms[draft.gameAccount.platform]
                  }
                  accessibilityLabel={t("edit") + " " + t(editTitleKey[id])}
                  leading={
                    id === "club" && draft.club ? (
                      <ClubMark club={draft.club} size={36} />
                    ) : (
                      <Icon name={id === "club" ? "shield" : "gamepad"} size={22} />
                    )
                  }
                  trailing={<Icon name="edit" />}
                  onPress={() => void run(() => goTo(id))}
                />
              ))}
            </List>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Icon name="info" size={18} />
              <Text role="hint" style={{ flex: 1 }} color="muted-foreground">
                {language === "es"
                  ? "Podrás cambiar estos datos en tu perfil."
                  : "You can change these details in your profile."}
              </Text>
            </View>
          </View>
        );
      return (
        <View style={{ gap: theme.spacing[3] }}>
          <Text>{draft.path === "organization" ? t("organizationPath") : t("invitationPath")}</Text>
          {draft.organizationName ? (
            <Text>
              {t("orgName")}: {draft.organizationName}
            </Text>
          ) : null}
          {draft.path === "invitation" ? <Text>{t("invitationToken")}: ••••</Text> : null}
          {draft.path === "invitation" && !flow.preview ? (
            <Button
              variant="outline"
              label={t("inspect")}
              loading={busy}
              onPress={() =>
                void run(async () => {
                  await flow.inspectInvitation();
                  refresh();
                })
              }
            />
          ) : null}
          {draft.path === "invitation" && flow.preview ? (
            <Text>
              {flow.preview.organizationName} · {flow.preview.competitionName}
            </Text>
          ) : null}
          {draft.gameAccount.identifier ? (
            <Text>
              {t("identifier")}: {draft.gameAccount.identifier}
            </Text>
          ) : (
            <Text>{t("optionalAccount")}</Text>
          )}
          {draft.club && searched !== clubQuery ? (
            <Text>
              {t("club")}: {draft.club.name}
            </Text>
          ) : null}
          {missingRequiredStep(draft) ? (
            <Text color="danger">
              {t("required")}: {missingRequiredStep(draft)}
            </Text>
          ) : null}
          {stepsForPath(draft.path ?? "player")
            .slice(1, -1)
            .map((editStep) => (
              <Button
                key={editStep}
                variant="ghost"
                label={`${t("edit")} ${t(editTitleKey[editStep])}`}
                onPress={() => void run(() => goTo(editStep))}
              />
            ))}
        </View>
      );
  }
}
