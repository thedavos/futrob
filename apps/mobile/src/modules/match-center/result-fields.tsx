import type { Dispatch } from "react";
import { Pressable, View } from "react-native";
import {
  ADMINISTRATIVE_RESULT_KINDS,
  candidateOrientation,
  type AdministrativeDraftEvent,
  type AdministrativeInput,
} from "@futrob/sdk";
import { theme } from "@/theme/theme";
import { Icon, Input, Text } from "@/ui";
import type { MatchCenterCopy } from "./match-center-copy";
import { EvidenceWarnings, ManualPlayers, type Shared } from "./selection-record";

export function ResultChoice({
  label,
  selected,
  onPress,
  disabled = false,
  checkbox = false,
  name = label,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  checkbox?: boolean;
  name?: string;
}) {
  return (
    <Pressable
      accessibilityRole={checkbox ? "checkbox" : "radio"}
      accessibilityLabel={name}
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: theme.controlHeight,
        flexDirection: "row",
        alignItems: "center",
        gap: theme.spacing[2],
        padding: theme.spacing[2],
        borderWidth: 1,
        borderRadius: theme.corner.md,
        borderColor: selected ? theme.colors.primary : theme.colors.border,
      }}
    >
      <View
        style={{
          width: 20,
          height: 20,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: checkbox ? theme.corner.sm : 10,
          borderWidth: 1,
          borderColor: selected ? theme.colors.primary : theme.colors.input,
        }}
      >
        {selected ? <Icon name="check" size={16} color="primary" /> : null}
      </View>
      <Text style={{ flex: 1 }}>{label}</Text>
    </Pressable>
  );
}

export function decisionLabel(
  copy: MatchCenterCopy,
  kind: NonNullable<AdministrativeInput["kind"]>,
) {
  return kind === "manual_result" ? copy.manualResult : copy.administrative[kind];
}

export function ResultFields({
  input,
  dispatch,
  view,
  copy,
  candidates,
  at,
  manual,
}: Shared & {
  input: AdministrativeInput;
  dispatch: Dispatch<AdministrativeDraftEvent>;
}) {
  const matches = candidates.filter((candidate) => candidateOrientation(view, candidate));
  const gap = { gap: theme.spacing[2] };
  return (
    <>
      {!input.origin ? (
        <View accessibilityRole="radiogroup" style={gap}>
          <Text role="label">{copy.decisionType}</Text>
          {ADMINISTRATIVE_RESULT_KINDS.map((kind) => (
            <ResultChoice
              key={kind}
              label={decisionLabel(copy, kind)}
              selected={kind === input.kind}
              onPress={() => dispatch({ type: "choose_kind", kind })}
            />
          ))}
        </View>
      ) : null}
      {!input.origin && input.kind && input.kind !== "manual_result" ? (
        <View accessibilityRole="radiogroup" style={gap}>
          <Text role="label">{copy.winner}</Text>
          {[view.home, view.away].map((team) => (
            <ResultChoice
              key={team.teamId}
              label={team.name}
              selected={input.winningTeamId === team.teamId}
              onPress={() => dispatch({ type: "choose_winner", teamId: team.teamId })}
            />
          ))}
        </View>
      ) : null}
      {input.kind
        ? input.slots.map((slot) => {
            const { officialSlot } = slot;
            const title = copy.slot(officialSlot);
            // A typed-in score only counts in the official match it was entered for.
            const choices = manual
              ? matches.filter((candidate) => manual.slotOf(candidate) === officialSlot)
              : matches;
            const edit = (change: Partial<Omit<typeof slot, "officialSlot">>) =>
              dispatch({ type: "edit_slot", officialSlot, change });
            return (
              <View key={officialSlot} style={gap}>
                <Text role="label">{title}</Text>
                {choices.length || slot.source === "provider" ? (
                  <View accessibilityRole="radiogroup" style={gap}>
                    {(["administrative", "provider"] as const).map((source) => {
                      const label = source === "administrative" ? copy.manualScore : copy.eaMatch;
                      return (
                        <ResultChoice
                          key={source}
                          label={label}
                          name={`${title} · ${label}`}
                          selected={slot.source === source}
                          onPress={() => edit({ source })}
                        />
                      );
                    })}
                  </View>
                ) : null}
                {slot.source === "administrative" ? (
                  <View
                    style={{ flexDirection: "row", gap: theme.spacing[2], alignItems: "flex-end" }}
                  >
                    {(["home", "away"] as const).map((side) => {
                      const label = copy.goalsFor(view[side].name);
                      return (
                        <View key={side} style={{ flex: 1 }}>
                          <Input
                            label={label}
                            accessibilityLabel={`${title} · ${label}`}
                            inputMode="numeric"
                            maxLength={2}
                            value={side === "home" ? slot.homeGoals : slot.awayGoals}
                            onChangeText={(text) =>
                              edit(side === "home" ? { homeGoals: text } : { awayGoals: text })
                            }
                          />
                        </View>
                      );
                    })}
                  </View>
                ) : (
                  <View accessibilityRole="radiogroup" style={gap}>
                    {choices.map((candidate) => {
                      const id = candidate.reference.externalId;
                      const reversed = candidateOrientation(view, candidate) === "reversed";
                      const taken = input.slots.some(
                        (other) =>
                          other.officialSlot !== officialSlot &&
                          other.source === "provider" &&
                          other.providerExternalId === id,
                      );
                      const score = `${candidate.home.name} ${candidate.home.goals}–${candidate.away.goals} ${candidate.away.name}`;
                      const origin =
                        manual?.source(candidate) ?? `${at(candidate.occurredAt)} · EA · ${id}`;
                      const label = `${score}${reversed ? " · " + copy.reversed : ""}\n${origin}`;
                      return (
                        <View key={id}>
                          <ResultChoice
                            label={label}
                            name={`${title} · ${label}`}
                            selected={slot.providerExternalId === id}
                            disabled={taken}
                            onPress={() => edit({ providerExternalId: id })}
                          />
                          <ManualPlayers candidate={candidate} manual={manual} />
                          <EvidenceWarnings candidate={candidate} copy={copy} />
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>
            );
          })
        : null}
    </>
  );
}
