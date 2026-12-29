import { Meter, Illustration } from "@/ui/player-art";
import { useState } from "react";
import { View } from "react-native";
import type { GetMyGameProfileResponse } from "@futrob/api-contracts";
import { theme } from "@/theme/theme";
import { Button, Tabs, Card, List, ListItem, Icon, Text } from "@/ui";
import { insightsFormat } from "./insights-format";
import type { PlayerInsightsCopy } from "./player-insights-copy";

export type FormComparison = NonNullable<
  Extract<GetMyGameProfileResponse, { status: "ready" }>["insights"]
>;

/** The API sends the requirement; an older one that omits it always compared ten matches. */
const DEFAULT_REQUIRED = 10;
const pitchLine = theme.colors["muted-foreground"] + "66";

/** Last five appearances against the previous five, or how many are missing to compare. */
export function FormPanel({
  comparison,
  copy,
  partialNotice = true,
  onShowAll,
  onChoosePeriod,
  onReport,
}: {
  onChoosePeriod?: () => void;
  onReport?: () => void;
  comparison: FormComparison;
  partialNotice?: boolean;
  copy: PlayerInsightsCopy;
  /** Set when a narrower period is selected and widening it could complete the sample. */
  onShowAll: (() => void) | undefined;
}) {
  if (comparison.status === "ready") return <ReadyComparison comparison={comparison} copy={copy} />;
  const { required = DEFAULT_REQUIRED, count, periodCovered } = comparison;
  const missing = comparison.missing ?? Math.max(0, required - (count ?? 0));
  const es = copy.locale.startsWith("es");
  if (comparison.status === "insufficient" && onChoosePeriod && onReport && count != null) {
    const percent = Math.round((100 * count) / required);
    return (
      <>
        <Card>
          <Illustration name="pending" size={100} />
          <Text role="heading" tabular>
            {es
              ? `Faltan ${missing} ${missing === 1 ? "partido" : "partidos"}`
              : `${missing} more needed`}
          </Text>
          <Text role="small" color="muted-foreground" tabular style={{ lineHeight: 18.5 }}>
            {es
              ? `Necesitas ${required} apariciones para comparar dos grupos de\u00a0${required / 2}.`
              : `You need ${required} appearances to compare two groups of ${required / 2}.`}
          </Text>
          <View style={{ gap: theme.spacing[1] }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <Text role="small" tabular style={{ flexShrink: 1 }}>
                {es ? `${count} de ${required} apariciones` : `${count} of ${required} appearances`}
              </Text>
              <Text role="strong">{percent} %</Text>
            </View>
            <Meter value={percent} />
          </View>
          <Button
            variant="outline"
            label={es ? "Ampliar periodo" : "Extend period"}
            onPress={onChoosePeriod}
          />
        </Card>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
          <Icon name="info" size={18} />
          <Text role="hint" color="muted-foreground" style={{ flex: 1 }}>
            {periodCovered === false
              ? copy.form.notCovered
              : es
                ? "Mientras tanto, puedes consultar tus estadísticas y tu informe."
                : "You can still review your stats and report."}
          </Text>
        </View>
        <Button
          variant="outline"
          label={es ? "Ver mi informe" : "View my report"}
          onPress={onReport}
        />
      </>
    );
  }
  return (
    <Card title={copy.form.title}>
      {comparison.status === "partial" ? (
        <>
          {partialNotice ? <Text>{copy.form.partial}</Text> : null}
          {comparison.reason ? (
            <Text color="muted-foreground">{copy.form.partialReasons[comparison.reason]}</Text>
          ) : null}
        </>
      ) : (
        <>
          <Illustration name="calendar" />
          <Text role="title">{copy.form.few(required)}</Text>
          <Meter value={(100 * (comparison.count ?? 0)) / required} />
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

function LegendKey({ label, current = false }: { label: string; current?: boolean }) {
  return (
    <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
      <View
        style={{
          width: 10,
          height: 10,
          backgroundColor: theme.colors[current ? "primary" : "muted-foreground"],
        }}
      />
      <Text role="small" color="muted-foreground">
        {label}
      </Text>
    </View>
  );
}

function ReadyComparison({
  comparison: { current, previous, delta, roles },
  copy,
}: {
  comparison: Extract<FormComparison, { status: "ready" }>;
  copy: PlayerInsightsCopy;
}) {
  const [section, setSection] = useState<"comparison" | "positions">("comparison");
  const es = copy.locale.startsWith("es");
  const format = insightsFormat(copy);
  const points = delta?.accuracyPoints;
  const trend =
    points != null && points !== 0
      ? es
        ? `La precisión de pase ${points > 0 ? "subió" : "bajó"} ${format.number(Math.abs(points))} ${Math.abs(points) === 1 ? "punto porcentual" : "puntos porcentuales"} entre ambos bloques.`
        : `Pass accuracy ${points > 0 ? "rose" : "fell"} by ${format.number(Math.abs(points))} percentage ${Math.abs(points) === 1 ? "point" : "points"} between blocks.`
      : copy.form.previous;
  const rows = (["rating", "goals", "assists", "accuracy"] as const).map((key) => {
    const print = key === "accuracy" ? format.percent : format.number;
    const change = delta?.[key === "accuracy" ? "accuracyPoints" : key] ?? null;
    // The service returns means for each complete half of the comparison.
    const total = key === "goals" || key === "assists";
    const display = (value: number | null) =>
      value === null || !total ? value : Math.round(value * (DEFAULT_REQUIRED / 2));
    // Use the same units for the labels and the bars, even below one assist per game.
    const previousValue = display(previous[key]);
    const currentValue = display(current[key]);
    const difference = display(change);
    const signed = difference === null ? null : format.signed(difference);
    return {
      key,
      previousValue,
      currentValue,
      max:
        key === "accuracy"
          ? 1
          : key === "rating"
            ? 10
            : Math.max(1, currentValue ?? 0, previousValue ?? 0),
      label: copy.form[key],
      previous: print(previousValue),
      current: print(currentValue),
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
    <>
      <Tabs
        stretch
        variant="pills"
        label={copy.form.title}
        items={[
          { id: "comparison", label: es ? "Comparación" : "Comparison" },
          { id: "positions", label: es ? "Posiciones" : "Positions" },
        ]}
        value={section}
        onChange={setSection}
      />
      {section === "positions" ? (
        <View
          style={{
            flexDirection: "row",
            backgroundColor: theme.colors.accent,
            borderWidth: 1,
            borderColor: pitchLine,
            borderRadius: theme.corner.lg,
            alignItems: "center",
            minHeight: 204,
            overflow: "hidden",
          }}
        >
          <View
            style={{
              position: "absolute",
              left: "50%",
              height: "100%",
              width: 1,
              backgroundColor: pitchLine,
            }}
          />
          <View
            style={{
              position: "absolute",
              alignSelf: "center",
              left: "50%",
              marginLeft: -29,
              width: 58,
              aspectRatio: 1,
              borderRadius: 100,
              borderWidth: 1,
              borderColor: pitchLine,
            }}
          />
          {(["left", "right"] as const).map((side) => (
            <View
              key={side}
              style={{
                position: "absolute",
                [side]: -1,
                width: "16%",
                height: "54%",
                borderWidth: 1,
                borderColor: pitchLine,
              }}
            />
          ))}
          {(["goalkeeper", "defense", "midfield", "attack"] as const).map((key) => {
            const role = roles.find((item) => item.role === key);
            return (
              <View
                key={key}
                style={{
                  flex: { goalkeeper: 0.56, defense: 0.56, midfield: 1.04, attack: 1.84 }[key],
                  alignItems: "center",
                  gap: 4,
                }}
              >
                {role?.rating != null ? (
                  <>
                    <Text
                      role="tiny"
                      tabular
                      color={key === "midfield" ? "foreground" : "primary"}
                      style={{
                        backgroundColor:
                          key === "midfield" ? theme.colors.muted : theme.colors.accent,
                        fontFamily: theme.fontFamily.bold,
                        lineHeight: 17,
                        paddingHorizontal: 10,
                        paddingVertical: 3,
                        borderRadius: theme.corner.lg,
                        overflow: "hidden",
                      }}
                    >
                      {format.number(role.rating)}
                    </Text>
                    <Text role="strong" style={{ textAlign: "center" }}>
                      {copy.roles[role.role]}
                    </Text>
                  </>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : (
        <Card>
          <View
            style={{ flexDirection: "row", justifyContent: "space-between" }}
            accessible
            accessibilityLabel={copy.form.previous}
          >
            <LegendKey label={es ? "5 anteriores" : "Previous 5"} />
            <LegendKey current label={es ? "Últimos 5" : "Last 5"} />
          </View>
          {rows.map((row) => (
            <View
              key={row.key}
              accessible
              accessibilityLabel={copy.form.row(row.label, row.previous, row.current, row.change)}
              style={{ gap: theme.spacing[1], paddingVertical: 0.25 }}
            >
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text role="strong">{es && row.key === "rating" ? "Rating medio" : row.label}</Text>
                <Text color={row.tone} role="smallStrong">
                  {es && row.key === "accuracy" && row.change && points != null
                    ? format.signed(points) + " pp"
                    : row.change}
                </Text>
              </View>
              {[row.previousValue, row.currentValue].map((value, i) => (
                <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    {value !== null ? (
                      <Meter value={(100 * value) / row.max} muted={i === 0} />
                    ) : null}
                  </View>
                  <Text role="smallStrong" style={{ minWidth: 36, textAlign: "right" }}>
                    {i ? row.current : row.previous}
                  </Text>
                </View>
              ))}
            </View>
          ))}
        </Card>
      )}
      {section === "positions" ? (
        <List label={copy.form.byRole}>
          {roles.map((role) => (
            <ListItem
              key={role.role}
              leading={
                <Icon
                  size={22}
                  name={
                    role.role === "attack"
                      ? "target"
                      : role.role === "midfield"
                        ? "matches"
                        : "shield"
                  }
                />
              }
              title={copy.roles[role.role]}
              description={copy.matches(role.count)}
              trailing={
                <Text role="strong" tabular>
                  {format.number(role.rating)}
                </Text>
              }
            />
          ))}
        </List>
      ) : null}
      <View style={{ flexDirection: "row", gap: theme.spacing[2], alignItems: "flex-start" }}>
        <Icon name="info" size={18} />
        <Text role="hint" color="muted-foreground" style={{ flex: 1 }}>
          {section === "comparison"
            ? trend
            : es
              ? "Rating medio por posición según las alineaciones de EA."
              : "Average rating by position from EA line-ups."}
        </Text>
      </View>
    </>
  );
}
