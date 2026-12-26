import { View } from "react-native";
import type { EncounterViewDto } from "@futrob/api-contracts";
import type { EncounterPreview, OfficialSlot } from "@futrob/sdk";
import { theme } from "@/theme/theme";
import { Button, Card, Text } from "@/ui";
import type { ManualEvidence } from "./manual-result";
import type { MatchCenterCopy } from "./match-center-copy";
import { SectionHeading } from "./match-center-parts";
import { ManualPlayers, SeriesLine } from "./selection-record";

export function EncounterHeader({
  view,
  copy,
  at,
}: {
  readonly view: EncounterViewDto;
  readonly copy: MatchCenterCopy;
  readonly at: (iso: string) => string;
}) {
  return (
    <View style={{ gap: theme.spacing[2] }}>
      <Text role="caption" color="muted-foreground">
        {view.round
          ? `${view.competition.name} · ${copy.round(view.round.number, view.round.total)}`
          : view.competition.name}
      </Text>
      <Text role="heading" accessibilityRole="header">
        {`${view.home.name} ${copy.vs} ${view.away.name}`}
      </Text>
      <Text>{at(view.scheduledStartAt)}</Text>
      <Text role="caption" color="muted-foreground">
        {copy.timeZone(view.competition.timeZone)}
      </Text>
    </View>
  );
}

/** The draft of the Team's proposal, before it is sent. */
export function SlotsSection({
  view,
  copy,
  preview,
  at,
  manual,
  onClear,
}: {
  readonly manual?: ManualEvidence;
  readonly view: EncounterViewDto;
  readonly copy: MatchCenterCopy;
  readonly preview: EncounterPreview;
  readonly at: (iso: string) => string;
  readonly onClear: (slot: OfficialSlot) => void;
}) {
  return (
    <Card>
      <SectionHeading title={copy.slotsTitle} />
      {preview.slots.map((slot) => {
        const kickoff = view.officialMatches.find((match) => match.officialSlot === slot.slot);
        return (
          <View key={slot.slot}>
            <View style={{ gap: theme.spacing[1] }}>
              <Text role="label">
                {copy.slot(slot.slot)}
                {kickoff ? ` · ${at(kickoff.scheduledStartAt)}` : null}
              </Text>

              {slot.kind === "unmatched" ? <Text color="warning">{copy.slotUnmatched}</Text> : null}
              {slot.kind === "scored" ? (
                <>
                  <Text role="score">{`${view.home.name} ${slot.score.home}–${slot.score.away} ${view.away.name}`}</Text>
                  {slot.candidate ? (
                    <>
                      <Text role="caption" color="muted-foreground">
                        {manual?.source(slot.candidate) ??
                          copy.slotPlayed(
                            slot.candidate.reference.externalId,
                            at(slot.candidate.occurredAt),
                          )}
                      </Text>
                      <ManualPlayers candidate={slot.candidate} manual={manual} />
                    </>
                  ) : null}
                </>
              ) : null}
            </View>
            {slot.kind === "unassigned" ? null : (
              <Button
                variant="ghost"
                label={copy.slotClear(slot.slot)}
                onPress={() => onClear(slot.slot)}
              />
            )}
          </View>
        );
      })}
      <View accessibilityLiveRegion="polite" style={{ gap: theme.spacing[1] }}>
        {preview.series.kind === "incomplete" ? (
          <Text role="caption" color="muted-foreground">
            {copy.previewIncomplete}
          </Text>
        ) : (
          <SeriesLine view={view} copy={copy} preview={preview} />
        )}
        <Text role="caption" color="muted-foreground">
          {copy.previewNote}
        </Text>
      </View>
    </Card>
  );
}
