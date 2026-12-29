import { StatTiles } from "./stat-tiles";
import { NextEncounter } from "./next-encounter";
import { Illustration } from "@/ui/player-art";
import { LastMatchScore } from "./last-match-score";

import { Pressable, View } from "react-native";
import type {
  AccessibleCompetitionDto,
  PlayerExternalClubAssociationDto,
} from "@futrob/api-contracts";
import { resultSourceCopy } from "@/modules/competition/result-source";
import type { MobileLanguage } from "@/modules/identity/mobile-copy";
import { theme } from "@/theme/theme";
import { Button, Card, EmptyState, Text } from "@/ui";
import { type playerHomeCopy } from "./player-home-copy";
import type { PlayerHomeModel } from "./player-home-model";

type Copy = ReturnType<typeof playerHomeCopy>;

export type SlotProps = {
  copy: Copy;
  language: MobileLanguage;
  retry: () => void;
  refreshing: boolean;
};

function SectionError({ title, copy, retry, refreshing }: SlotProps & { title: string }) {
  return (
    <Card title={title}>
      <Text color="muted-foreground">{copy.sectionFailed}</Text>
      <Button
        variant="outline"
        label={copy.retry}
        accessibilityLabel={copy.retrySection(title)}
        loading={refreshing}
        onPress={retry}
      />
    </Card>
  );
}

export function ClubChoices({
  clubs,
  copy,
  selected,
  onSelect,
}: {
  clubs: readonly PlayerExternalClubAssociationDto[];
  copy: Copy;
  selected: string | undefined;
  onSelect: (externalClubId: string) => void;
}) {
  return (
    <View style={{ gap: theme.spacing[2] }}>
      <Text role="label" color="muted-foreground">
        {copy.club}
      </Text>
      {clubs.map((club) => {
        const active = club.externalClubId === selected;
        return (
          <Button
            key={`${club.providerKey}:${club.externalClubId}`}
            variant={active ? "secondary" : "outline"}
            label={club.externalClubName}
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(club.externalClubId)}
          />
        );
      })}
    </View>
  );
}

export function Hero({
  model,
  clubs,
  onSelect,

  ...slot
}: SlotProps & {
  model: PlayerHomeModel;
  clubs: readonly PlayerExternalClubAssociationDto[];
  onSelect: (externalClubId: string) => void;
}) {
  const { copy } = slot;
  const hero = model.hero;
  switch (hero.kind) {
    case "next-encounter":
      return (
        <NextEncounter encounter={hero.encounter} clubId={model.selectedClub?.externalClubId} />
      );
    case "no-upcoming":
      return <EmptyState title={copy.noUpcomingTitle} description={copy.noUpcomingDescription} />;
    case "no-competitions":
      return (
        <EmptyState title={copy.noCompetitionsTitle} description={copy.noCompetitionsDescription} />
      );
    case "select-club":
    case "invalid-club":
      return (
        <Card title={hero.kind === "select-club" ? copy.selectClubTitle : copy.invalidClubTitle}>
          <Text color="muted-foreground">
            {hero.kind === "select-club" ? copy.selectClubDescription : copy.invalidClubDescription}
          </Text>
          <ClubChoices clubs={clubs} copy={copy} selected={undefined} onSelect={onSelect} />
        </Card>
      );
    case "onboarding":
      return (
        <>
          <Illustration name="team" size={140} />
          <EmptyState title={copy.onboardingTitle} description={copy.onboardingDescription} />
        </>
      );
    case "error":
      return <SectionError title={copy.nextTitle} {...slot} />;
  }
}

export function Invitations({
  slot,
  ...props
}: SlotProps & { slot: PlayerHomeModel["invitations"] }) {
  const { copy } = props;
  if (slot.kind === "error") return <SectionError title={copy.invitationsTitle} {...props} />;
  return (
    <Card title={copy.invitationsTitle}>
      <Text>
        {slot.kind === "pending" ? copy.pendingInvitations(slot.count) : copy.noInvitations}
      </Text>
    </Card>
  );
}

export function EaCard({ slot, ...props }: SlotProps & { slot: PlayerHomeModel["eaCard"] }) {
  const { copy } = props;
  if (slot.kind === "hidden") return null;
  if (slot.kind === "error") return <SectionError title={copy.eaTitle} {...props} />;
  return (
    <Card title={copy.eaTitle}>
      {slot.kind === "linked" ? (
        <>
          <Text style={{ fontFamily: theme.fontFamily.semibold }}>{slot.gamertag}</Text>
          <Text role="caption" color="muted-foreground">
            {copy.eaLinked}
          </Text>
        </>
      ) : (
        <Text color="muted-foreground">{copy.eaUnlinked}</Text>
      )}
    </Card>
  );
}

export function Performance({
  slot,
  ...props
}: SlotProps & { slot: PlayerHomeModel["performance"] }) {
  const { copy, language } = props;
  switch (slot.kind) {
    case "error":
      return <SectionError title={copy.performanceTitle} {...props} />;
    case "hidden":
    case "onboarding":
    case "invalid-club":
      return null;
    case "stats":
      return (
        <View style={{ gap: 18 }}>
          <View
            style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
          >
            <Text role="title">
              {language === "es" ? "Forma reciente · EA" : "Recent form · EA"}
            </Text>
            <View style={{ flexDirection: "row", gap: 5 }}>
              {slot.profile.evolution.slice(-5).map(({ outcome, occurredAt }, index) => {
                const color = (
                  {
                    win: "success",
                    draw: "warning",
                    loss: "danger",
                    unknown: "muted-foreground",
                  } as const
                )[outcome];
                return (
                  <Text
                    key={occurredAt + index}
                    role="tiny"
                    color={color}
                    style={{
                      paddingVertical: 4,
                      fontFamily: theme.fontFamily.bold,
                      lineHeight: 16,
                      textAlign: "center",
                      minWidth: 24,
                      backgroundColor: theme.colors[color] + "1a",
                      borderRadius: 6,
                    }}
                  >
                    {
                      (language === "es"
                        ? { win: "V", draw: "E", loss: "D", unknown: "—" }
                        : { win: "W", draw: "D", loss: "L", unknown: "—" }
                      )[outcome]
                    }
                  </Text>
                );
              })}
            </View>
          </View>
          <StatTiles profile={slot.profile} copy={copy} language={language} />
        </View>
      );
    case "empty-matches":
      return (
        <Card title={copy.performanceTitle}>
          <Text color="muted-foreground">{copy.statsEmpty}</Text>
        </Card>
      );
    case "locked":
    case "needs-club":
    case "needs-game-account":
      return (
        <Card title={copy.performanceTitle}>
          <Text color="muted-foreground">{copy.statsUnavailable}</Text>
        </Card>
      );
  }
}

export function LastMatch({ slot, ...props }: SlotProps & { slot: PlayerHomeModel["bottomLeft"] }) {
  const { copy } = props;
  switch (slot.kind) {
    case "error":
      return <SectionError title={copy.lastMatchTitle} {...props} />;
    case "hidden":
    case "onboarding":
    case "invalid-club":
      return null;
    case "last-match":
      return <LastMatchScore last={slot.last} {...props} />;
    case "empty-matches":
      return (
        <EmptyState title={copy.lastMatchEmptyTitle} description={copy.lastMatchEmptyDescription} />
      );
    case "locked":
    case "needs-club":
    case "needs-game-account":
      return (
        <Card title={copy.lastMatchTitle}>
          <Text color="muted-foreground">{copy.lastMatchLocked}</Text>
        </Card>
      );
  }
}

export function Competitions({
  slot,
  onOpen,
  ...props
}: SlotProps & {
  slot: PlayerHomeModel["bottomRight"];
  onOpen: (competition: AccessibleCompetitionDto["competition"]) => void;
}) {
  const { copy, language } = props;
  if (slot.kind === "error") return <SectionError title={copy.competitionsTitle} {...props} />;
  if (slot.kind === "empty") return <EmptyState title={copy.competitionsEmpty} />;
  return (
    <Card title={copy.competitionsTitle}>
      <View style={{ gap: theme.spacing[3] }}>
        {slot.competitions.map(({ competition }) => {
          const detail = `${copy.format[competition.format]} · ${copy.status[competition.status]} · ${resultSourceCopy(language, competition.resultSource).line}`;
          return (
            <Pressable
              key={competition.id}
              accessibilityRole="button"
              accessibilityLabel={`${competition.name}, ${detail}`}
              onPress={() => onOpen(competition)}
              style={{ minHeight: theme.controlHeight, justifyContent: "center", gap: 2 }}
            >
              <Text numberOfLines={1} style={{ fontFamily: theme.fontFamily.semibold }}>
                {competition.name}
              </Text>
              <Text role="caption" color="muted-foreground">
                {detail}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}
