import { View } from "react-native";
import type { GetMyGameProfileResponse } from "@futrob/api-contracts";
import { theme } from "@/theme/theme";
import { Button, Card, List, ListItem, ListSection, Text } from "@/ui";
import { insightsFormat } from "./insights-format";
import type { PlayerInsightsCopy } from "./player-insights-copy";

export type FormComparison = NonNullable<
  Extract<GetMyGameProfileResponse, { status: "ready" }>["insights"]
>;

/** The API sends the requirement; an older one that omits it always compared ten matches. */
const DEFAULT_REQUIRED = 10;

/** Last five appearances against the previous five, or how many are missing to compare. */
export function FormPanel({
  comparison,
  copy,
  onShowAll,
}: {
  comparison: FormComparison;
  copy: PlayerInsightsCopy;
  /** Set when a narrower period is selected and widening it could complete the sample. */
  onShowAll: (() => void) | undefined;
}) {
  if (comparison.status === "ready") return <ReadyComparison comparison={comparison} copy={copy} />;
  const { required = DEFAULT_REQUIRED, count, periodCovered } = comparison;
  const missing = comparison.missing ?? Math.max(0, required - (count ?? 0));
  return (
    <Card title={copy.form.title}>
      {comparison.status === "partial" ? (
        <>
          <Text>{copy.form.partial}</Text>
          {comparison.reason ? (
            <Text color="muted-foreground">{copy.form.partialReasons[comparison.reason]}</Text>
          ) : null}
        </>
      ) : (
        <>
          <Text>{copy.form.few(required)}</Text>
          <Text color="muted-foreground">
            {copy.form.progress(comparison.count, required, missing)}
          </Text>
        </>
      )}
      {periodCovered === false ? (
        <Text color="muted-foreground">{copy.form.notCovered}</Text>
      ) : null}
      {onShowAll ? (
        <Button variant="secondary" label={copy.period.showAll} onPress={onShowAll} />
      ) : null}
    </Card>
  );
}

function ReadyComparison({
  comparison: { current, previous, delta, roles },
  copy,
}: {
  comparison: Extract<FormComparison, { status: "ready" }>;
  copy: PlayerInsightsCopy;
}) {
  const format = insightsFormat(copy);
  const rows = (["rating", "goals", "assists", "accuracy"] as const).map((key) => {
    const print = key === "accuracy" ? format.percent : format.number;
    const change = delta?.[key === "accuracy" ? "accuracyPoints" : key] ?? null;
    const signed = change === null ? null : format.signed(change);
    return {
      key,
      label: copy.form[key],
      previous: print(previous[key]),
      current: print(current[key]),
      change: signed !== null && key === "accuracy" ? copy.form.points(signed) : signed,
      tone:
        change === null || change === 0
          ? ("muted-foreground" as const)
          : change > 0
            ? ("success" as const)
            : ("danger" as const),
    };
  });
  return (
    <Card title={copy.form.title}>
      <Text color="muted-foreground">{copy.form.previous}</Text>
      {rows.map((row) => (
        <View
          key={row.key}
          accessible
          accessibilityLabel={copy.form.row(row.label, row.previous, row.current, row.change)}
          style={{ gap: theme.spacing[1] }}
        >
          <Text role="caption" color="muted-foreground">
            {row.label}
          </Text>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "baseline",
              justifyContent: "space-between",
              gap: theme.spacing[2],
            }}
          >
            <Text role="score">
              {row.previous} → {row.current}
            </Text>
            {row.change ? (
              <Text role="label" color={row.tone} style={{ fontVariant: ["tabular-nums"] }}>
                {row.change}
              </Text>
            ) : null}
          </View>
        </View>
      ))}
      <ListSection title={copy.form.byRole}>
        <List>
          {roles.map((role) => (
            <ListItem
              key={role.role}
              title={copy.roles[role.role]}
              description={copy.matches(role.count)}
              trailing={<Text role="label">{format.number(role.rating)}</Text>}
            />
          ))}
        </List>
      </ListSection>
    </Card>
  );
}
