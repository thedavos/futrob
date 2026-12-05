import type { PreviewCompetitionFixtureResponse } from "@futrob/api-contracts";
import { applyStyles, Caption, Heading, Text } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import {
  fixtureByeLabel,
  fixtureRoundLabel,
  fixtureSideLabel,
  fixtureStageLabel,
} from "./competition-fixture-labels.ts";
import { styles } from "./competition-fixture-page.styles.ts";
import { competitionFixtureView } from "./competition-fixture-view.ts";

/**
 * What the server would save, read like the calendar but without links: none of these
 * Encounters exists yet. A Swiss preview shows round 1; later rounds pair as results come in.
 */
export function FixtureGeneratePreview({
  preview,
}: {
  readonly preview: PreviewCompetitionFixtureResponse;
}) {
  const { locale, t } = useI18n();
  const view = competitionFixtureView(preview);
  if (!view) return null;
  const kickoff = getDateTimeFormat(locale, {
    timeZone: view.timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  const day = getDateTimeFormat(locale, {
    timeZone: view.timeZone,
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const rounds = view.stages.flatMap((stage) => stage.rounds);
  const encounters = rounds.flatMap((round) => round.encounters);
  const starts = rounds.map((round) => Date.parse(round.scheduledStartAt));
  return (
    <section aria-labelledby="fixture-preview-title" {...applyStyles(styles.preview)}>
      <div {...applyStyles(styles.generateCopy)}>
        <Heading as="h3" id="fixture-preview-title">
          {t("fixture.preview.title")}
        </Heading>
        <Caption as="p" role="status">
          {t("fixture.preview.summary", {
            rounds: rounds.length,
            encounters: encounters.length,
            first: day.format(Math.min(...starts)),
            last: day.format(Math.max(...starts)),
          })}
        </Caption>
      </div>
      {/* Long calendars scroll here, so the confirmation below stays in reach. */}
      <div
        aria-label={t("fixture.preview.label")}
        role="region"
        tabIndex={0}
        {...applyStyles(styles.previewScroll)}
      >
        {view.stages.map((stage) => (
          <section
            key={stage.id}
            aria-labelledby={`preview-${stage.id}`}
            {...applyStyles(styles.round)}
          >
            {view.stages.length > 1 ? (
              <Heading as="h4" id={`preview-${stage.id}`}>
                {fixtureStageLabel(stage.kind, t)}
              </Heading>
            ) : null}
            {stage.rounds.map((round) => (
              <div key={round.id} {...applyStyles(styles.previewRound)}>
                <Text weight="semibold">
                  {fixtureRoundLabel(round.name, t)} ·{" "}
                  <time dateTime={round.scheduledStartAt}>
                    {kickoff.format(new Date(round.scheduledStartAt))}
                  </time>
                </Text>
                {round.encounters.length === 0 ? (
                  <Caption as="p">
                    {t("fixture.round.pending", { number: round.number - 1 })}
                  </Caption>
                ) : (
                  <ul {...applyStyles(styles.previewList)}>
                    {round.encounters.map((encounter) => (
                      <li key={encounter.id}>
                        <Caption as="span" tone="default">
                          {encounter.kind === "bye"
                            ? fixtureByeLabel(encounter.home, encounter.away, t)
                            : `${fixtureSideLabel(encounter.home, t)} ${t("encounter.vs")} ${fixtureSideLabel(encounter.away, t)}`}
                          {encounter.group
                            ? ` · ${t("fixture.group", { group: encounter.group })}`
                            : ""}
                        </Caption>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </section>
        ))}
      </div>
    </section>
  );
}
