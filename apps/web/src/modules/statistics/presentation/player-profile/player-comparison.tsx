import type { GetMyGameProfileResponse } from "@futrob/api-contracts";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Card,
  Heading,
  Caption,
  Table,
  TableHeader,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
  typography,
} from "@futrob/ui";
import { space } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
type Insights = NonNullable<Extract<GetMyGameProfileResponse, { status: "ready" }>["insights"]>;
const roles = {
  attack: "player.matchDetail.position.forward",
  defense: "player.matchDetail.position.defender",
  midfield: "player.matchDetail.position.midfielder",
  goalkeeper: "player.matchDetail.position.goalkeeper",
  unknown: "player.position.unknown",
} as const;
const metrics = {
  rating: "player.metric.rating",
  goals: "player.metric.goals",
  assists: "player.metric.assists",
  accuracy: "plus.passes",
} as const;
const styles = stylex.create({
  card: { display: "flex", flexDirection: "column", padding: space.s4, gap: space.s3, minWidth: 0 },
  table: { overflowX: "auto" },
  roles: { display: "flex", flexWrap: "wrap", gap: space.s4 },
});
export function PlayerComparison({ insights }: { insights: Insights }) {
  const { t, locale } = useI18n();
  const format = getNumberFormat(locale, { maximumFractionDigits: 2 });
  const delta = getNumberFormat(locale, { maximumFractionDigits: 2, signDisplay: "exceptZero" });
  const print = (n: number | null, percent = false) =>
    n === null ? "—" : percent ? format.format(n * 100) + "%" : format.format(n);
  const change =
    insights.status === "ready" &&
    insights.previous.rating !== null &&
    insights.current.rating !== null
      ? insights.current.rating - insights.previous.rating
      : null;
  return (
    <Card {...applyStyles(styles.card)}>
      <Heading className={typography.title}>{t("plus.compare")}</Heading>
      {insights.status === "ready" ? (
        <>
          <Caption>
            {t("plus.about")}{" "}
            {change === null
              ? null
              : t(change > 0 ? "plus.up" : change < 0 ? "plus.down" : "plus.equal")}
          </Caption>
          <div {...applyStyles(styles.table)}>
            <Table aria-label={t("plus.compare")}>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">{t("plus.metric")}</TableHead>
                  <TableHead scope="col" align="end">
                    {t("plus.previous")}
                  </TableHead>
                  <TableHead scope="col" align="end">
                    {t("plus.current")}
                  </TableHead>
                  <TableHead scope="col" align="end">
                    {t("plus.delta")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(["rating", "goals", "assists", "accuracy"] as const).map((k) => {
                  const a = insights.previous[k],
                    b = insights.current[k],
                    percent = k === "accuracy";
                  return (
                    <TableRow key={k}>
                      <TableCell>{t(metrics[k])}</TableCell>
                      <TableCell align="end">{print(a, percent)}</TableCell>
                      <TableCell align="end">{print(b, percent)}</TableCell>
                      <TableCell align="end">
                        {a === null || b === null
                          ? "—"
                          : delta.format((b - a) * (percent ? 100 : 1)) + (percent ? " pp" : "")}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <Heading as="h3">{t("plus.roles")}</Heading>
          <div {...applyStyles(styles.roles)}>
            {insights.roles.map((row) => (
              <Caption key={row.role}>
                {t(roles[row.role])} · {print(row.rating)} (
                {t("player.statistics.matchesCount", { count: row.count })})
              </Caption>
            ))}
          </div>
        </>
      ) : (
        <Caption>{t(insights.status === "partial" ? "plus.partial" : "plus.few")}</Caption>
      )}
    </Card>
  );
}
