import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { ArrowRightIcon, GearSixIcon, LightningIcon } from "@phosphor-icons/react";
import { MONTHLY_PRICE_USD } from "@futrob/billing";
import type { PlayerPlan } from "@futrob/api-contracts";
import {
  AdaptiveDialog,
  AdaptiveDialogBody,
  AdaptiveDialogContent,
  AdaptiveDialogDescription,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
  AdaptiveDialogTrigger,
  Button,
  Caption,
  LoadingIndicator,
  Heading,
  applyStyles,
  typography,
} from "@futrob/ui";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import stadium from "@/assets/landing-stadium.webp";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { StatusBadge } from "@/shared/presentation/status/status-badge.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { PaymentControls, type PlayerPaymentView } from "./payment-controls.tsx";
import { styles } from "./player-plan-card.styles.ts";

export function usePlayerPlan() {
  return useQuery({
    queryKey: queryKeys.billing.playerPlan(),
    refetchOnWindowFocus: "always",
    refetchInterval: 30_000,
    refetchOnMount: true,
    staleTime: 0,
    queryFn: ({ signal }) => browserSdkClient().billing.getPlayerPlan({ signal }),
    retry: false,
  });
}

export function PlayerPlanCard({
  plan,
  children,
  preview,
  hasComparison,
}: {
  plan: ReturnType<typeof usePlayerPlan>;
  children: ReactNode;
  preview: ReactNode;
  hasComparison: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { t } = useI18n();
  const client = useQueryClient();
  const key = queryKeys.billing.playerPlan();
  const change = useMutation({
    mutationFn: (enabled: boolean) => browserSdkClient().billing.setPlayerOptIn(enabled),
    onSuccess: async (data) => {
      // A focus or interval read started before the write must not undo the confirmed choice.
      await client.cancelQueries({ queryKey: key, exact: true });
      client.setQueryData(key, data);
      setOpen(false);
      await client.invalidateQueries({
        queryKey: [...queryKeys.gameData.all, "me", "game-profile"],
        refetchType: "none",
      });
    },
    onError: () => client.invalidateQueries({ queryKey: key }),
  });
  if (plan.isPending) return <LoadingIndicator label={t("plus.loading")} />;
  // A failed poll keeps the last plan: the open checkout must not lose what was typed in it.
  if (!plan.data)
    return (
      <RetryAlert
        message={t("plus.accessError")}
        retry={() => void plan.refetch()}
        t={t}
        variant="warning"
      />
    );
  const access = plan.data;
  return (
    <PaymentControls
      player={access}
      onHandoff={() => setOpen(false)}
      renderPlayer={(payment) => (
        <PlanPanel
          preview={preview}
          hasComparison={hasComparison}
          access={access}
          payment={payment}
          open={open}
          setOpen={setOpen}
          toggle={() => change.mutate(!access.optedIn)}
          updating={change.isPending}
          failed={change.isError}
        >
          {children}
        </PlanPanel>
      )}
    />
  );
}

function PlanPanel({
  access,
  payment,
  open,
  setOpen,
  toggle,
  updating,
  failed,
  children,
  preview,
  hasComparison,
}: {
  access: PlayerPlan;
  payment: PlayerPaymentView;
  open: boolean;
  setOpen: (next: boolean) => void;
  toggle: () => void;
  updating: boolean;
  failed: boolean;
  children: ReactNode;
  preview: ReactNode;
  hasComparison: boolean;
}) {
  const { t } = useI18n();
  const status = payment.status;
  const order = status?.order;
  const included = access.eligible && !access.optedIn;
  const unavailable = !!status && !status.enabled;
  const showOffer = order === null && !access.personal;
  const canBuy =
    !access.active && !access.eligible && showOffer && !!status?.enabled && !payment.failed;
  const pending =
    order?.phase === "pending" || order?.phase === "creating" || order?.phase === "past_due";
  const busy = updating || payment.busy;
  const price = t("pricing.plus.price", { price: MONTHLY_PRICE_USD.player_premium });
  const subscribing = !access.active && !access.eligible && !access.personal && !order;
  const title = (
    <div {...applyStyles(styles.title)}>
      <LightningIcon weight="fill" size={20} aria-hidden {...applyStyles(styles.bolt)} />
      <Heading as="h2" className={typography.title}>
        {t("plus.title")}
      </Heading>
      {access.active ? (
        <StatusBadge domain="plan" status="active" label={t("plus.enabled")} />
      ) : null}
    </div>
  );
  const toggleButton = (
    <Button
      dense
      variant={access.optedIn ? "outline" : "default"}
      type="button"
      disabled={busy}
      onClick={toggle}
    >
      {t(access.optedIn ? "plus.off" : "plus.on")}
    </Button>
  );
  const trigger = (
    <AdaptiveDialogTrigger
      render={
        <Button
          dense
          variant={canBuy ? "default" : "outline"}
          type="button"
          aria-label={t(canBuy ? "pricing.plus.get" : "plus.manage")}
        />
      }
    >
      {canBuy ? (
        <>
          {t("pricing.plus.get")}
          <ArrowRightIcon size={15} aria-hidden />
        </>
      ) : (
        <>
          <GearSixIcon size={16} aria-hidden />
          <span {...applyStyles(styles.manageLabel)}>{t("plus.manageShort")}</span>
        </>
      )}
    </AdaptiveDialogTrigger>
  );
  const showManage =
    !!order ||
    (access.eligible && access.active) ||
    access.optedIn ||
    payment.failed ||
    !!status?.receipts.length;
  const notice = pending
    ? t("plus.paymentPending")
    : payment.failed
      ? t("billing.pay.error")
      : null;
  return (
    <section aria-label={t("plus.title")} {...applyStyles(styles.section)}>
      <AdaptiveDialog
        open={open}
        onOpenChange={(next) => {
          if (!next && busy) return;
          if (!next) payment.reset();
          setOpen(next);
        }}
      >
        {access.active ? (
          <div {...applyStyles(styles.header)}>
            <div {...applyStyles(styles.summary)}>
              {title}
              {hasComparison ? <Caption>{t("plus.about")}</Caption> : null}
            </div>
            {showManage ? trigger : null}
          </div>
        ) : (
          <div {...applyStyles(styles.offer)}>
            <div {...applyStyles(styles.hero)}>
              <img alt="" src={stadium} {...applyStyles(styles.photo)} />
              <div {...applyStyles(styles.heroCopy)}>
                {title}
                <Heading as="h3" className={typography.title}>
                  {t("plus.pitch")}
                </Heading>
                <p {...applyStyles(typography.body, styles.description)}>{t("plus.offer")}</p>
              </div>
            </div>
            {showOffer ? preview : null}
            <div {...applyStyles(styles.footer)}>
              {access.optedIn && !access.eligible ? <Caption>{t("plus.inactive")}</Caption> : null}
              {included ? (
                <Caption className={styles.description}>{t("plus.eligible")}</Caption>
              ) : null}
              <div {...applyStyles(styles.actions)}>
                {included || showOffer ? (
                  <strong {...applyStyles(typography.body, styles.price)}>
                    {included ? t("plus.includedPrice") : price}
                  </strong>
                ) : null}
                {canBuy ? (
                  <Caption className={styles.cancelNote}>{t("plus.monthly")}</Caption>
                ) : null}
                {payment.loading && !included ? (
                  <LoadingIndicator label={t("plus.loading")} />
                ) : null}
                <div {...applyStyles(styles.buttons)}>
                  {included ? toggleButton : null}
                  {canBuy || showManage ? trigger : null}
                </div>
              </div>
              {!open && unavailable && !access.eligible && !order ? (
                <Caption className={styles.description}>{t("plus.unavailable")}</Caption>
              ) : null}
            </div>
          </div>
        )}
        {!open && notice ? <Caption role="status">{notice}</Caption> : null}
        {!open && failed ? <Caption role="alert">{t("plus.fail")}</Caption> : null}
        <AdaptiveDialogContent closeLabel={t("common.close")} hideClose={busy}>
          <AdaptiveDialogHeader className={styles.dialogHeader}>
            <div {...applyStyles(styles.title)}>
              <LightningIcon weight="fill" size={20} aria-hidden {...applyStyles(styles.bolt)} />
              <AdaptiveDialogTitle>{t("plus.title")}</AdaptiveDialogTitle>
              {subscribing ? (
                <strong {...applyStyles(typography.body, styles.dialogPrice)}>{price}</strong>
              ) : null}
            </div>
            <AdaptiveDialogDescription>
              {access.active
                ? t("plus.active")
                : access.eligible
                  ? t("plus.eligible")
                  : order
                    ? t(pending ? "plus.paymentPending" : "plus.title")
                    : t("plus.monthly")}
            </AdaptiveDialogDescription>
          </AdaptiveDialogHeader>
          <AdaptiveDialogBody className={styles.body}>
            {access.personal && access.eligible ? <Caption>{t("plus.personal")}</Caption> : null}
            {access.optedIn && !access.eligible ? <Caption>{t("plus.inactive")}</Caption> : null}
            {access.eligible || access.optedIn ? <div>{toggleButton}</div> : null}
            {failed ? <Caption role="alert">{t("plus.fail")}</Caption> : null}
            {payment.controls}
          </AdaptiveDialogBody>
        </AdaptiveDialogContent>
      </AdaptiveDialog>
      {access.active ? children : null}
    </section>
  );
}
