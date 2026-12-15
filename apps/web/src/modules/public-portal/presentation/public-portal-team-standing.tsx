import type { PublicTeamStandingDto } from "@futrob/api-contracts";
import { applyStyles, Badge, Caption, Score, Text } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import { PortalFormStrip } from "./public-portal-form-strip.tsx";
import { PortalPointsDeducted } from "./public-portal-shared.tsx";
import { teamStyles as styles } from "./public-portal-team.styles.ts";

type StandingProps = {
  readonly standing: PublicTeamStandingDto;
  readonly inHeader?: boolean;
};

export function StandingLabel({ standing, inHeader }: StandingProps) {
  const { t } = useI18n();
  const { row, groupLabel } = standing;
  const table = groupLabel
    ? t("standings.group.title", { label: groupLabel })
    : t("portal.team.standings.overall");
  return (
    <div {...applyStyles(styles.standingLabel)}>
      {inHeader ? (
        <Caption as="span" className={styles.tableName}>
          {t("portal.team.position", { position: row.position, table })}
        </Caption>
      ) : (
        <>
          <Badge variant={row.position === 1 && !row.withdrawn ? "primary" : "neutral"}>
            {t("portal.teams.position", { position: row.position })}
          </Badge>
          <Text weight="semibold" className={styles.tableName}>
            {table}
          </Text>
        </>
      )}
      {row.withdrawn ? <Badge variant="warning">{t("standings.swiss.withdrawn")}</Badge> : null}
    </div>
  );
}

export function StandingPoints({
  standing: { row },
  size,
}: {
  readonly standing: PublicTeamStandingDto;
  readonly size?: "header" | "directory";
}) {
  const { locale, t } = useI18n();
  return (
    <div {...applyStyles(styles.points)}>
      <Score
        as="span"
        size="table"
        className={[
          styles.net,
          size === "header" && styles.headerPoints,
          size === "directory" && styles.directoryPoints,
        ]}
      >
        {t("standings.summary.points", { points: getNumberFormat(locale).format(row.points) })}
      </Score>
      {row.pointsDeducted && row.pointsDeducted > 0 ? (
        <Caption as="span" className={styles.deduction}>
          <span aria-hidden="true">{t("portal.teams.deduction")}</span>
          <PortalPointsDeducted points={row.pointsDeducted} />
        </Caption>
      ) : null}
    </div>
  );
}

export function StandingRecord({ standing: { row }, inHeader }: StandingProps) {
  const { t } = useI18n();
  return (
    <div {...applyStyles(styles.standingLine, inHeader && styles.record)}>
      <Caption as="span">
        {t("portal.cover.podium.record", {
          wins: row.wins,
          draws: row.draws,
          losses: row.losses,
        })}
        {row.byes ? ` · ${t("standings.swiss.byes", { count: row.byes })}` : null}
      </Caption>
      {row.form.length ? <PortalFormStrip compact form={row.form} t={t} /> : null}
    </div>
  );
}

export function TeamStanding({ standing }: { readonly standing: PublicTeamStandingDto }) {
  return (
    <li {...applyStyles(styles.standing)}>
      <div {...applyStyles(styles.standingLine)}>
        <StandingLabel standing={standing} />
        <StandingPoints standing={standing} />
      </div>
      <StandingRecord standing={standing} />
    </li>
  );
}
