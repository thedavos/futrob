import type { CompetitionDraftDto, CompetitionFormatDto } from "@futrob/api-contracts";
import { DEFAULT_MAX_ROSTER_SIZE } from "@futrob/teams";
import {
  ClockIcon,
  InfoIcon,
  ShieldCheckIcon,
  UsersThreeIcon,
  UserCircleIcon,
  CaretDownIcon,
} from "@phosphor-icons/react";
import { applyStyles, typography, Caption, Separator } from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { styles } from "./competition-rules-page.styles.ts";

export function FormatHero({
  draft,
  t,
}: {
  readonly draft: CompetitionDraftDto;
  readonly t: Translator;
}) {
  const {
    competition: { teams, format, status },
    rules: { maxRosterSize },
  } = draft;
  const players = t("competitionRules.value.players", {
    count: maxRosterSize ?? DEFAULT_MAX_ROSTER_SIZE,
  });
  return (
    <section {...applyStyles(styles.hero)}>
      <svg
        {...applyStyles(styles.pitch)}
        focusable="false"
        viewBox="0 0 352 173"
        aria-hidden="true"
        fill="none"
      >
        <g transform="translate(34 -4) rotate(-15 166 90)">
          <g stroke="var(--muted-foreground)" opacity=".29" strokeWidth="1.25">
            <rect x="5" y="5" width="286" height="176" />
            <path d="M148 5V181M291 39H241V147H291M291 67H270V119H291M241 72Q220 93 241 114M5 40H55V146H5M5 66H25V119H5" />
            <circle cx="148" cy="93" r="29" />
            <circle cx="148" cy="93" r="2" />
            <circle cx="259" cy="93" r="2" />
            <path d="M280 5Q280 16 291 16M280 181Q280 170 291 170" />
          </g>
          <g stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path
              d="M68 115 Q94 38 153 55M171 61Q187 79 213 108M229 108Q244 91 270 90"
              strokeDasharray="4 5"
              opacity=".8"
            />
            <path d="M147 48l8 7-9 4 M204 106l10 3-3-10 M261 85l10 5-9 6" opacity=".9" />
            <g fill="currentColor" stroke="var(--card)" strokeWidth="4">
              <circle cx="65" cy="124" r="7" />
              <circle cx="164" cy="56" r="7" />
              <circle cx="221" cy="115" r="7" />
            </g>
          </g>
          <g stroke="var(--muted-foreground)" strokeLinecap="round" opacity=".63" strokeWidth="2">
            <path d="M126 79l8 8m0-8-8 8m77-27 8 8m0-8-8 8m-35 52 8 8m0-8-8 8m63-74 8 8m0-8-8 8M96 107l8 8m0-8-8 8" />
          </g>
        </g>
      </svg>
      <div {...applyStyles(styles.summary)}>
        <h2 {...applyStyles(typography.caption, styles.muted)}>{t("competitionRules.summary")}</h2>
        <strong {...applyStyles(typography.title)}>{t(`competitionRules.format.${format}`)}</strong>
        <div {...applyStyles(typography.caption, styles.facts)}>
          <span {...applyStyles(styles.inline)}>
            <UsersThreeIcon aria-hidden size={16} {...applyStyles(styles.factIcon)} />
            {teams.max === null
              ? t("competitionRules.format.teamsAtLeast", { min: teams.min })
              : t("competitionRules.format.teamsRange", { min: teams.min, max: teams.max })}
          </span>
          <span {...applyStyles(styles.inline)}>
            <UserCircleIcon aria-hidden size={16} {...applyStyles(styles.factIcon)} />
            {maxRosterSize === null
              ? t("competitionRules.roster.default", { players })
              : t("competitionRules.roster.limit", { players })}
          </span>
        </div>
        {status === "draft" && (
          <Caption {...applyStyles(styles.muted)}>{t("competitionRules.notice.draft")}</Caption>
        )}
      </div>
    </section>
  );
}

/** Fixed platform behavior (standings order, 24 h confirmation); not stored per competition. */
export function PlatformRules({
  collapsible = false,
  format,
  t,
}: {
  readonly collapsible?: boolean;
  readonly format: CompetitionFormatDto;
  readonly t: Translator;
}) {
  const tiebreaks = [
    t("competitionRules.tiebreaks.points"),
    ...(format === "swiss" ? [t("competitionRules.tiebreaks.buchholz")] : []),
    t("competitionRules.tiebreaks.goalDifference"),
    t("competitionRules.tiebreaks.goalsFor"),
  ];
  const heading = (
    <div>
      <h2 {...applyStyles(typography.body, styles.heading)}>
        <ShieldCheckIcon aria-hidden size={17} {...applyStyles(styles.icon)} />
        {t("competitionRules.common")}
      </h2>
      <Caption {...applyStyles(styles.muted)}>{t("competitionRules.commonDescription")}</Caption>
    </div>
  );
  const content = (
    <>
      <Separator />
      <section {...applyStyles(styles.stack)}>
        <h3 {...applyStyles(typography.body, styles.heading)}>{t("competitionRules.order")}</h3>
        <ol {...applyStyles(styles.list)}>
          {tiebreaks.map((criterion, index) => (
            <li key={criterion} {...applyStyles(typography.body, styles.inline)}>
              <span aria-hidden {...applyStyles(typography.caption, styles.index)}>
                {index + 1}
              </span>
              {criterion}
            </li>
          ))}
        </ol>
        <dl {...applyStyles(styles.list)}>
          <div {...applyStyles(typography.body, styles.fact)}>
            <dt {...applyStyles(styles.muted)}>{t("competitionRules.awayGoals")}</dt>
            <dd {...applyStyles(typography.body, styles.value)}>
              {t("competitionRules.awayGoalsOff")}
            </dd>
          </div>
        </dl>
      </section>
      <Separator />
      <section {...applyStyles(styles.stack)}>
        <h3 {...applyStyles(typography.body, styles.heading)}>
          {t("competitionRules.results.title")}
        </h3>
        <div {...applyStyles(styles.inline)}>
          <span {...applyStyles(styles.clock)}>
            <ClockIcon aria-hidden size={18} />
          </span>
          <div>
            <div {...applyStyles(typography.title)}>
              {t("competitionRules.results.windowValue")}
            </div>
            <Caption {...applyStyles(styles.muted)}>{t("competitionRules.confirm")}</Caption>
          </div>
        </div>
        <p {...applyStyles(typography.body, styles.muted)}>
          {t("competitionRules.results.fallback")}
        </p>
      </section>
      <Separator />
      <p {...applyStyles(typography.caption, styles.muted, styles.note)}>
        <InfoIcon aria-hidden size={15} {...applyStyles(styles.icon)} />
        {t("competitionRules.results.officialOnly")}
      </p>
    </>
  );
  return collapsible ? (
    <details {...applyStyles(styles.box)}>
      <summary {...applyStyles(styles.disclosure)}>
        {heading}
        <CaretDownIcon aria-hidden size={16} {...applyStyles(styles.caret)} />
      </summary>
      <div {...applyStyles(styles.stack)}>{content}</div>
    </details>
  ) : (
    <aside {...applyStyles(styles.box, styles.stack)}>
      {heading}
      {content}
    </aside>
  );
}
