import { GlobeHemisphereWestIcon, UserMinusIcon } from "@phosphor-icons/react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { applyStyles, Caption, Heading, Text } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { fixtureRoundLabel, fixtureStageLabel } from "./competition-fixture-labels.ts";
import { styles } from "./competition-fixture-page.styles.ts";
import { ByeRow, EncounterRow, UnpairedRound } from "./competition-fixture-rows.tsx";
import type { SwissFixtureView, FixtureStageView } from "./competition-fixture-view.ts";
import type { FixtureCalendarScope } from "./fixture-calendar-parts.tsx";
import type { FixtureNotice } from "./fixture-generate-form.tsx";
import { SwissRoundActions } from "./swiss-fixture-actions.tsx";
import type { SwissFixtureCommands } from "./swiss-fixture-commands.ts";

export function SwissStage({
  commands,
  competitionId,
  onNotice,
  organizationId,
  stage,
  swiss,
  timeZone,
}: FixtureCalendarScope & {
  readonly commands: SwissFixtureCommands | undefined;
  readonly onNotice: (notice: FixtureNotice) => void;
  readonly stage: FixtureStageView;
  readonly swiss: SwissFixtureView;
  readonly timeZone: string;
}) {
  const { locale, t } = useI18n();
  const navigate = useNavigate({ from: "/orgs/$orgId/competitions/$competitionId/fixture" });
  const focusRound = useRouterState({ select: (state) => state.location.search.focusRound });
  // Without an explicit choice, follow the latest pairing when the fixture refreshes.
  const current = stage.rounds.find((item) => item.number === swiss.currentRoundNumber);
  const round = stage.rounds.find((item) => item.id === focusRound) ?? current ?? stage.rounds[0];
  function selectRound(id: string | undefined) {
    void navigate({
      replace: true,
      resetScroll: false,
      search: (previous) => ({ ...previous, focusRound: id }),
    });
  }
  const kickoff = getDateTimeFormat(locale, {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  const matches = round?.encounters.filter((item) => item.kind !== "bye") ?? [];
  const byes = round?.encounters.filter((item) => item.kind === "bye") ?? [];
  const canClose = matches.some((item) => item.kind === "match");
  const manage = commands && round === current && (canClose || swiss.withdrawable.length > 0);
  return (
    <section aria-labelledby={stage.id} {...applyStyles(styles.stage)}>
      <div {...applyStyles(styles.between)}>
        <Heading as="h2" id={stage.id} className={styles.phase}>
          {fixtureStageLabel(stage.kind, t)}
        </Heading>
        <Caption className={styles.inline}>
          <GlobeHemisphereWestIcon aria-hidden size={16} />
          {t("fixture.timeZone", { zone: timeZone })}
        </Caption>
      </div>
      <div {...applyStyles(styles.between)}>
        <Text look="label" className={styles.inline}>
          <span aria-hidden="true" {...applyStyles(styles.progress)}>
            {stage.rounds.map((item) => (
              <span
                key={item.id}
                {...applyStyles(styles.segment, item.encounters.length > 0 && styles.paired)}
              />
            ))}
          </span>
          {t("fixture.swiss.progress", { paired: swiss.roundsPaired, total: swiss.roundsTotal })}
        </Text>
        {swiss.withdrawn.length > 0 && (
          <Caption className={[styles.inline, styles.withdrawn]}>
            <UserMinusIcon aria-hidden size={16} />
            {t("fixture.swiss.withdrawn", {
              teams: swiss.withdrawn
                .map((team) => team.name ?? t("fixture.side.unknownTeam"))
                .join(", "),
            })}
          </Caption>
        )}
      </div>
      <div role="group" aria-labelledby={stage.id} {...applyStyles(styles.selector)}>
        {stage.rounds.map((item) => {
          const selected = item === round;
          const label = fixtureRoundLabel(item.name, t);
          const isCurrent = item === current && !!commands;
          const status = isCurrent
            ? t("fixture.swiss.current")
            : item.encounters.length > 0
              ? t("fixture.swiss.paired")
              : t("fixture.swiss.unpaired");
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={selected}
              aria-label={label}
              aria-description={status}
              onClick={() => selectRound(item === current ? undefined : item.id)}
              {...applyStyles(styles.choice, selected && styles.selected)}
            >
              <span>{label}</span>
              <span {...applyStyles(styles.choiceStatus, isCurrent && styles.currentStatus)}>
                {status}
              </span>
            </button>
          );
        })}
      </div>
      {round && (
        <section
          key={round.id}
          aria-label={fixtureRoundLabel(round.name, t)}
          {...applyStyles(styles.card)}
        >
          {round.encounters.length === 0 && <UnpairedRound kickoff={kickoff} round={round} t={t} />}
          {matches.length > 0 && (
            <ol {...applyStyles(styles.list)}>
              {matches.map((encounter) => (
                <li key={encounter.id}>
                  <EncounterRow
                    competitionId={competitionId}
                    organizationId={organizationId}
                    encounter={encounter}
                    timeZone={timeZone}
                    t={t}
                    featured={
                      round === current && matches.length === 1 && encounter.kind === "match"
                    }
                  />
                </li>
              ))}
            </ol>
          )}
          {(byes.length > 0 || manage) && (
            <div {...applyStyles(styles.foot)}>
              {byes.map((encounter) => (
                <ByeRow key={encounter.id} encounter={encounter} t={t} />
              ))}
              {manage && (
                <SwissRoundActions
                  canClose={canClose}
                  commands={commands}
                  onNotice={onNotice}
                  onRoundClosed={() => {
                    if (focusRound) selectRound(undefined);
                  }}
                  organizationId={organizationId}
                  roundNumber={round.number}
                  swiss={swiss}
                />
              )}
            </div>
          )}
        </section>
      )}
    </section>
  );
}
