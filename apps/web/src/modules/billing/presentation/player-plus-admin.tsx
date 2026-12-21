import type { AssignPlayerPlus } from "@futrob/api-contracts";
import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRightIcon,
  ClockCounterClockwiseIcon,
  MagnifyingGlassIcon,
  UserCircleIcon,
} from "@phosphor-icons/react";
import {
  applyStyles,
  Button,
  Caption,
  LoadingIndicator,
  Field,
  FieldLabel,
  Input,
  typography,
  useToast,
} from "@futrob/ui";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { StatusBadge } from "@/shared/presentation/status/status-badge.tsx";
import { ShellPitch } from "@/shared/presentation/shell/shell-pitch.tsx";
import { PlanChangeReview } from "./plan-change-review.tsx";
import { styles } from "./plan-admin.styles.ts";

export function PlayerPlusAdmin() {
  const { t } = useI18n();
  const [actorId, setActorId] = useState("");
  const [target, setTarget] = useState("");
  const id = useId();
  return (
    <section {...applyStyles(styles.personal)}>
      <header {...applyStyles(styles.hero)}>
        <ShellPitch {...applyStyles(styles.pitch)} />
        <UserCircleIcon size={26} aria-hidden />
        <h2 {...applyStyles(typography.title)}>{t("plus.admin")}</h2>
      </header>
      <div {...applyStyles(styles.stack, styles.inset)}>
        <form
          {...applyStyles(styles.lookup)}
          onSubmit={(e) => {
            e.preventDefault();
            setTarget(actorId.trim());
          }}
        >
          <div {...applyStyles(styles.grow)}>
            <Field>
              <FieldLabel htmlFor={id}>{t("plus.id")}</FieldLabel>
              <Input
                dense
                id={id}
                autoComplete="off"
                required
                maxLength={160}
                value={actorId}
                onChange={(e) => {
                  setActorId(e.target.value);
                  setTarget("");
                }}
              />
            </Field>
          </div>
          <Button dense type="submit" variant="outline" disabled={!actorId.trim() || !!target}>
            <MagnifyingGlassIcon size={16} aria-hidden />
            {t("plus.lookup")}
          </Button>
        </form>
        {target && <PlayerSubscription key={target} actorId={target} />}
      </div>
    </section>
  );
}

function PlayerSubscription({ actorId }: { actorId: string }) {
  const { t, locale } = useI18n();
  const client = useQueryClient();
  const toast = useToast();
  const details = useQuery({
    queryKey: queryKeys.billing.playerPlus(actorId),
    meta: { requiresFreshAccess: true },
    queryFn: ({ signal }) => browserSdkClient().billing.getPlayerPlus(actorId, { signal }),
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  const id = useId();
  const [reason, setReason] = useState("");
  const [review, setReview] = useState<AssignPlayerPlus | null>(null);
  const save = useMutation({
    mutationFn: (input: AssignPlayerPlus) => browserSdkClient().billing.assignPlayerPlus(input),
    onSuccess: async () => {
      setReview(null);
      setReason("");
      await Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.billing.playerPlus(actorId) }),
        client.invalidateQueries({ queryKey: queryKeys.billing.playerPlan() }),
        client.invalidateQueries({ queryKey: [...queryKeys.gameData.all, "me", "game-profile"] }),
      ]);
      toast.show({ id: "player-plus-saved", variant: "success", title: t("plus.saved") });
    },
  });
  if (details.isPending) return <LoadingIndicator label={t("plus.loading")} />;
  if (details.isError || !details.data)
    return (
      <div>
        <Caption role="alert">{t("plus.lookupError")}</Caption>
        <Button dense variant="outline" onClick={() => void details.refetch()}>
          {t("plus.lookup")}
        </Button>
      </div>
    );
  const { state, recentChanges } = details.data;
  const format = getDateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });
  const status = state?.status;
  const cancel = review?.state.status === "canceled";
  const canCancel = status === "active" || status === "past_due";
  const canActivate = status !== "active";
  function preview(next: "active" | "canceled") {
    if (!reason.trim() || busy) return;
    save.reset();
    setReview({ actorId, reason: reason.trim(), state: { status: next } });
  }
  const busy = save.isPending || details.isFetching;
  return (
    <>
      <div {...applyStyles(styles.line)}>
        <h3 {...applyStyles(typography.label)}>{t("billing.admin.review.access")}</h3>
        <StatusBadge
          domain="plan"
          status={
            !status ? "default" : status === "trialing" || status === "canceled" ? "lapsed" : status
          }
          label={
            !status
              ? t("plus.none")
              : status === "trialing"
                ? t("plus.expired")
                : t(`billing.changes.status.${status}`)
          }
        />
      </div>
      {review && (cancel ? canCancel : canActivate) ? (
        <PlanChangeReview
          personal
          destructive={cancel}
          target={actorId}
          action={t(cancel ? "plus.cancel" : "plus.grant")}
          reason={review.reason}
          pending={save.isPending}
          disabled={details.isFetching}
          onEdit={() => {
            save.reset();
            setReview(null);
          }}
          onConfirm={() => save.mutate(review)}
        >
          {save.isError && <Caption role="alert">{t("plus.fail")}</Caption>}
        </PlanChangeReview>
      ) : (
        <form
          {...applyStyles(styles.lookup)}
          onSubmit={(event) => {
            event.preventDefault();
            preview(canActivate ? "active" : "canceled");
          }}
        >
          <div {...applyStyles(styles.grow)}>
            <Field>
              <FieldLabel htmlFor={id}>{t("plus.reason")}</FieldLabel>
              <Input
                dense
                id={id}
                required
                autoComplete="off"
                maxLength={500}
                value={reason}
                onChange={(event) => {
                  setReason(event.target.value);
                  save.reset();
                  setReview(null);
                }}
              />
            </Field>
          </div>
          {canActivate && (
            <Button dense type="submit" variant="outline" disabled={busy || !reason.trim()}>
              {t("billing.admin.review.grant")}
              <ArrowRightIcon size={16} aria-hidden />
            </Button>
          )}
          {canCancel && (
            <Button
              dense
              type="button"
              variant="outline"
              disabled={busy || !reason.trim()}
              onClick={() => preview("canceled")}
            >
              {t("billing.admin.review.cancel")}
              <ArrowRightIcon size={16} aria-hidden />
            </Button>
          )}
        </form>
      )}
      <section>
        <h3 {...applyStyles(typography.title)}>{t("billing.admin.review.history")}</h3>
        {recentChanges.length === 0 ? (
          <Caption>{t("billing.changes.empty")}</Caption>
        ) : (
          recentChanges.map((entry) => (
            <div key={entry.id} {...applyStyles(styles.event)}>
              <ClockCounterClockwiseIcon aria-hidden size={18} />
              <div>
                <p {...applyStyles(typography.label)}>
                  {entry.before
                    ? t(`billing.changes.status.${entry.before.state.status}`)
                    : t("plus.none")}{" "}
                  → {t(`billing.changes.status.${entry.after.state.status}`)}
                </p>
                <p {...applyStyles(typography.body)}>{entry.reason}</p>
                <Caption>
                  {format.format(new Date(entry.occurredAt))} UTC · {entry.changedByActorId}
                </Caption>
              </div>
            </div>
          ))
        )}
      </section>
    </>
  );
}
