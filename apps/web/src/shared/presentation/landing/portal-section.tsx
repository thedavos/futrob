"use client";

import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Caption,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  typography,
} from "@futrob/ui";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";
import { CheckIcon } from "@phosphor-icons/react";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { CupBracket } from "./cup-bracket.tsx";
import { CUP_CLUBS } from "./cup-bracket.model.ts";
import { FictionalCrest } from "./fictional-crest.tsx";
import { LandingSection } from "./landing-section.tsx";

const STANDINGS = [
  { club: 1, difference: "+9", points: 12 },
  { club: 0, difference: "+3", points: 7 },
  { club: 3, difference: "0", points: 6 },
  { club: 10, difference: "−4", points: 4 },
  { club: 5, difference: "−8", points: 0 },
] as const;

const POINT_KEYS = ["teams", "results", "rankings"] as const;

const styles = stylex.create({
  points: { listStyle: "none", margin: 0, padding: 0 },
  point: {
    display: "flex",
    alignItems: "center",
    gap: space.s3,
    paddingBlock: space.s2,
    fontWeight: 500,
  },
  accent: { color: colors.primary },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontVariantNumeric: "tabular-nums",
    textAlign: "end",
  },
  cell: {
    paddingBlock: space.s4,
    paddingInline: space.s1,
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
  },
  name: { textAlign: "start" },
  team: { display: "flex", alignItems: "center", gap: space.s2 },
  crest: { width: "1.75rem", flexShrink: 0 },
  caption: { textAlign: "start", paddingBlock: space.s4 },
  tabs: { marginInline: "auto", height: "calc(var(--control-height) + 6px)" },
});

function Standings() {
  const { t } = useI18n();
  return (
    <table {...applyStyles(typography.body, styles.table)}>
      <caption {...applyStyles(styles.caption)}>
        <Caption as="span">{t("landing.portal.podium.caption")}</Caption>
      </caption>
      <thead>
        <tr>
          <th scope="col" {...applyStyles(styles.cell, styles.name)}>
            {t("landing.features.table.club")}
          </th>
          <th scope="col" {...applyStyles(styles.cell)}>
            {t("landing.features.table.played")}
          </th>
          <th scope="col" {...applyStyles(styles.cell)}>
            {t("landing.features.table.goalDifference")}
          </th>
          <th scope="col" {...applyStyles(styles.cell)}>
            {t("landing.features.table.points")}
          </th>
        </tr>
      </thead>
      <tbody>
        {STANDINGS.map((row, index) => {
          const club = CUP_CLUBS[row.club];
          if (!club) return null;
          return (
            <tr key={club.name}>
              <th scope="row" {...applyStyles(styles.cell, styles.name)}>
                <span {...applyStyles(styles.team)}>
                  {index + 1}
                  <FictionalCrest crest={club.crest} {...applyStyles(styles.crest)} />
                  {club.name}
                </span>
              </th>
              <td {...applyStyles(styles.cell)}>4</td>
              <td {...applyStyles(styles.cell)}>{row.difference}</td>
              <td {...applyStyles(styles.cell, index === 0 && styles.accent)}>{row.points}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function PortalSection() {
  const { t } = useI18n();
  return (
    <LandingSection
      copy={
        <ul {...applyStyles(styles.points)}>
          {POINT_KEYS.map((key) => (
            <li key={key} {...applyStyles(styles.point)}>
              <CheckIcon aria-hidden="true" weight="bold" {...applyStyles(styles.accent)} />
              {t(`landing.portal.point.${key}`)}
            </li>
          ))}
        </ul>
      }
      id="portal"
      label={t("competition.overview.publishing.portal")}
      subtitle={t("landing.portal.subtitle")}
      title={t("landing.portal.title")}
    >
      <Tabs defaultValue="cup" variant="pills">
        <TabsList aria-label={t("landing.portal.title")} className={styles.tabs}>
          <TabsTrigger value="cup">{t("landing.portal.cup")}</TabsTrigger>
          <TabsTrigger value="league">{t("landing.portal.league")}</TabsTrigger>
        </TabsList>
        <TabsContent value="cup">
          <CupBracket />
        </TabsContent>
        <TabsContent value="league">
          <Standings />
        </TabsContent>
      </Tabs>
    </LandingSection>
  );
}
