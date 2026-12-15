import { assignPlayerPlusSchema } from "@futrob/api-contracts";
import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  applyStyles,
  Button,
  Caption,
  Card,
  CardContent,
  CardHeader,
  ChoiceGroup,
  ChoiceGroupItem,
  ChoiceGroupIndicator,
  Field,
  FieldLabel,
  Heading,
  Input,
  typography,
} from "@futrob/ui";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { styles } from "./plan-admin.styles.ts";

const actions = ["grant", "trial", "cancel"] as const;
export function PlayerPlusAdmin() {
  const { t } = useI18n();
  const [actorId, setActorId] = useState("");
  const [target, setTarget] = useState("");
  const id = useId();
  return (
    <Card>
      <CardHeader className={styles.header}>
        <Heading className={typography.title}>{t("plus.admin")}</Heading>
      </CardHeader>
      <CardContent className={styles.content}>
        <form
          {...applyStyles(styles.form)}
          onSubmit={(event) => {
            event.preventDefault();
            setTarget(actorId.trim());
          }}
        >
          <Field>
            <FieldLabel htmlFor={id}>{t("plus.id")}</FieldLabel>
            <Input
              id={id}
              name="actorId"
              required
              maxLength={160}
              value={actorId}
              onChange={(event) => {
                setActorId(event.currentTarget.value);
                setTarget("");
              }}
            />
          </Field>
          <Button type="submit" variant="outline" disabled={!actorId.trim() || !!target}>
            {t("plus.lookup")}
          </Button>
        </form>
        {target ? <PlayerSubscription key={target} actorId={target} /> : null}
      </CardContent>
    </Card>
  );
}

function PlayerSubscription({ actorId }: { actorId: string }) {
  const { t, locale } = useI18n();
  const client = useQueryClient();
  const details = useQuery({
    queryKey: queryKeys.billing.playerPlus(actorId),
    queryFn: ({ signal }) => browserSdkClient().billing.getPlayerPlus(actorId, { signal }),
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  const id = useId();
  const [action, setAction] = useState<(typeof actions)[number]>("grant");
  const save = useMutation({
    mutationFn: (data: FormData) => {
      const input = assignPlayerPlusSchema.parse({
        actorId,
        reason: data.get("reason"),
        state:
          action === "trial"
            ? { status: "trialing" }
            : { status: action === "grant" ? "active" : "canceled" },
      });
      return browserSdkClient().billing.assignPlayerPlus(input);
    },
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.billing.playerPlus(actorId) }),
        client.invalidateQueries({ queryKey: queryKeys.billing.playerPlan() }),
        client.invalidateQueries({ queryKey: [...queryKeys.gameData.all, "me", "game-profile"] }),
      ]);
    },
  });
  if (details.isPending) return <Caption role="status">{t("plus.loading")}</Caption>;
  if (details.isError)
    return (
      <div>
        <Caption role="alert">{t("plus.lookupError")}</Caption>
        <Button variant="outline" onClick={() => void details.refetch()}>
          {t("plus.lookup")}
        </Button>
      </div>
    );
  const { state, personal, recentChanges } = details.data;
  const format = (value: string) =>
    getDateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(
      new Date(value),
    ) + " UTC";
  const status = !state
    ? t("plus.none")
    : state.status === "trialing"
      ? personal
        ? t("billing.plan.status.trialing", { date: format(state.trialEndsAt) })
        : t("plus.expired") + " · " + format(state.trialEndsAt)
      : t(`billing.changes.status.${state.status}`);
  return (
    <>
      <Caption role="status">
        {t("plus.currentState")} · {status}
      </Caption>
      <form
        {...applyStyles(styles.form)}
        onChange={() => save.reset()}
        onSubmit={(event) => {
          event.preventDefault();
          if (!details.isFetching && !save.isPending)
            save.mutate(new FormData(event.currentTarget));
        }}
      >
        <ChoiceGroup
          aria-label={t("plus.admin")}
          value={action}
          onValueChange={(value) => {
            const next = actions.find((a) => a === value);
            if (next) {
              save.reset();
              setAction(next);
            }
          }}
        >
          {actions.map((a) => (
            <ChoiceGroupItem appearance="pill" key={a} value={a}>
              <ChoiceGroupIndicator />
              {t(`plus.${a}`)}
            </ChoiceGroupItem>
          ))}
        </ChoiceGroup>
        <Field>
          <FieldLabel htmlFor={id + "why"}>{t("plus.reason")}</FieldLabel>
          <Input id={id + "why"} name="reason" required maxLength={500} />
        </Field>
        <Button type="submit" disabled={save.isPending || details.isFetching}>
          {t("plus.save")}
        </Button>
        {save.isError || save.isSuccess ? (
          <Caption role="status">{t(save.isError ? "plus.fail" : "plus.saved")}</Caption>
        ) : null}
      </form>
      <Heading className={typography.title}>{t("billing.changes.title")}</Heading>
      {recentChanges.length === 0 ? (
        <Caption>{t("billing.changes.empty")}</Caption>
      ) : (
        recentChanges.map((entry) => (
          <div key={entry.id} {...applyStyles(styles.entry)}>
            <Caption>
              {format(entry.occurredAt)} · {entry.changedByActorId}
            </Caption>
            <Caption>
              {entry.before
                ? t(`billing.changes.status.${entry.before.state.status}`)
                : t("plus.none")}{" "}
              → {t(`billing.changes.status.${entry.after.state.status}`)} · {entry.reason}
            </Caption>
          </div>
        ))
      )}
    </>
  );
}
