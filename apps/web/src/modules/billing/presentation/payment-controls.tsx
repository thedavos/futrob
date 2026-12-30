import { playerPaymentCommandSchema, paymentCommandSchema } from "@futrob/api-contracts";
import { CreditCardIcon, EnvelopeSimpleIcon, ArrowRightIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CHECKOUT_CONSENT, CHECKOUT_VERSION, MONTHLY_PRICE_USD } from "@futrob/billing";
import type {
  PaymentStatus,
  PaymentCommandInput,
  PlayerPaymentCommandInput,
  PlayerPaymentStatus,
  PlayerPlan,
  RequestablePlanKey,
} from "@futrob/api-contracts";
import {
  Button,
  TextLink,
  Caption,
  LoadingIndicator,
  Input,
  Field,
  FieldLabel,
  Checkbox,
  applyStyles,
  Alert,
  AlertDescription,
} from "@futrob/ui";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { formatPlanDate, planNameKey } from "./plan-copy.ts";
import { styles } from "./organization-plan.styles.ts";
import { styles as playerStyles } from "./player-plan-card.styles.ts";
import { BillingCountrySelect } from "./billing-country-select.tsx";
import { tokenize, openHostedPayment } from "./checkout.ts";

const emptyDetails = {
  first_name: "",
  last_name: "",
  email: "",
  address: "",
  address_city: "",
  phone_number: "",
};

// SAFETY: This local object literal has only the six declared string keys and has not escaped.
const fields = Object.keys(emptyDetails) as (keyof typeof emptyDetails)[];

export type PlayerPaymentView = {
  controls: ReactNode;
  status: PaymentStatus | PlayerPaymentStatus | undefined;
  loading: boolean;
  busy: boolean;
  failed: boolean;
  reset: () => void;
};

export function PaymentControls({
  organizationId,
  manual,
  comparison,
  purchasable,
  player,
  renderPlayer,
  onHandoff,
}:
  | {
      player: PlayerPlan;
      renderPlayer: (view: PlayerPaymentView) => ReactNode;
      onHandoff: () => void;
      organizationId?: never;
      manual?: never;
      comparison?: never;
      purchasable?: never;
    }
  | {
      player?: never;
      renderPlayer?: never;
      onHandoff?: never;
      organizationId: string;
      manual: ReactNode;
      comparison: ReactNode;
      /** Plans the organization does not have yet. */
      purchasable: readonly RequestablePlanKey[];
    }) {
  const { t, locale } = useI18n();
  const id = useId();
  const [country, setCountry] = useState("PE");
  const [accepted, setAccepted] = useState(false);
  const [details, setDetails] = useState(emptyDetails);
  const [failed, setFailed] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const client = useQueryClient();
  const planKey = player ? queryKeys.billing.playerPlan() : queryKeys.billing.plan(organizationId);
  const paymentsKey = player
    ? queryKeys.billing.playerPayments()
    : queryKeys.billing.payments(organizationId);
  const status = useQuery<PaymentStatus | PlayerPaymentStatus>({
    queryKey: [...paymentsKey, country],
    refetchInterval: (query) => (query.state.data?.order?.phase === "pending" ? 15000 : false),
    retry: false,
    queryFn: async ({ signal }) => {
      const result = player
        ? await browserSdkClient().billing.playerPayment({ action: "status", country }, { signal })
        : await browserSdkClient().billing.payment(
            organizationId,
            { action: "status", country },
            { signal },
          );
      if (!("order" in result)) throw new Error("Invalid checkout response");
      if (result.order?.phase === "active" || result.order?.phase === "past_due")
        void client.invalidateQueries({ queryKey: planKey });
      return result;
    },
  });
  // A failed refresh cannot confirm whether manual requests or checkout are available.
  const data = status.isError ? undefined : status.data;
  const order = data?.order;
  async function openCheckout(payment: PaymentStatus | PlayerPaymentStatus, url: string) {
    await openHostedPayment(payment, url);
    // The hosted overlay needs to own focus outside our dialog.
    if (payment.provider === "paddle") onHandoff?.();
  }

  const action = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: async (command: PaymentCommandInput | PlayerPaymentCommandInput) => {
      const billing = browserSdkClient().billing;
      const result = player
        ? await billing.playerPayment(playerPaymentCommandSchema.parse(command))
        : await billing.payment(organizationId, paymentCommandSchema.parse(command));
      if (data && "url" in result && result.url) {
        if (command.action === "portal") window.location.assign(result.url);
        else await openCheckout(data, result.url);
      }
    },
    onSettled: async () => {
      setConfirm(false);
      setAccepted(false);
      await Promise.all([
        client.invalidateQueries({ queryKey: paymentsKey }),
        client.invalidateQueries({ queryKey: planKey }),
        client.invalidateQueries({
          queryKey: player
            ? queryKeys.identity.accountDeletion()
            : queryKeys.billing.planRequests(),
        }),
      ]);
    },
  });
  function reset() {
    setAccepted(false);
    setConfirm(false);
    setDetails(emptyDetails);
    setFailed(false);
    action.reset();
  }
  const checkout = async (plan: "player_premium" | "pro" | "league") => {
    setFailed(false);
    if (!accepted) return;
    const consent = { accepted: true as const, locale, version: CHECKOUT_VERSION };
    if (data?.provider !== "culqi") {
      action.mutate({ action: "checkout", plan, country, ...consent });
      return;
    }
    if (!data.publicKey) return;
    try {
      await tokenize(data.publicKey, plan, (token) => {
        if (!token) {
          setFailed(true);
          return;
        }
        action.mutate({
          action: "checkout",
          plan,
          country,
          ...consent,
          card: { ...details, token, accepted: true },
        });
      });
      if (player) {
        setAccepted(false);
        setDetails(emptyDetails);
        onHandoff();
      }
    } catch {
      setFailed(true);
    }
  };
  if (!player && data && !data.enabled) return manual;
  const busy = action.isPending || status.isFetching;
  const needsCard = data?.provider === "culqi";
  const plans = player ? (["player_premium"] as const) : purchasable;
  const canBuy = player
    ? !player.eligible && !player.personal && data?.enabled !== false
    : plans.length > 0;
  const controls = (
    <>
      {data && (!data.provider || (!order && !canBuy)) ? manual : comparison}
      {!order && canBuy ? (
        <BillingCountrySelect
          id={id}
          value={country}
          disabled={action.isPending}
          onChange={(next) => {
            reset();
            setCountry(next);
          }}
        />
      ) : null}
      {player && status.isPending && status.isFetching ? (
        <LoadingIndicator label={t("plus.loading")} />
      ) : null}
      {player && data && !data.enabled && !player.active && !player.eligible ? (
        <Caption>{t("plus.unavailable")}</Caption>
      ) : null}
      {status.isError ? (
        <RetryAlert
          message={t("billing.pay.error")}
          retry={() => void status.refetch()}
          t={t}
          variant="warning"
        />
      ) : failed || action.isError ? (
        <Alert variant="warning">
          <AlertDescription>{t("billing.pay.error")}</AlertDescription>
        </Alert>
      ) : null}
      {data && !data.provider && canBuy ? (
        <Caption role="status">
          {t(player ? "billing.pay.countryUnavailable" : "billing.pay.unavailable")}
        </Caption>
      ) : null}
      {data?.provider && (order || canBuy) ? (
        <Caption className={player && !order ? playerStyles.provider : undefined}>
          {player && !order ? <CreditCardIcon size={16} aria-hidden /> : null}
          {t("billing.pay.via", {
            provider: { stripe: "Stripe", paddle: "Paddle", culqi: "Culqi" }[data.provider],
          })}
        </Caption>
      ) : null}
      {data?.provider && !order && canBuy && data.contactVerified === false ? (
        <Alert variant="warning" icon={EnvelopeSimpleIcon}>
          <AlertDescription>{t("billing.disputes.verified")}</AlertDescription>
        </Alert>
      ) : null}
      {order && data ? (
        <>
          <Caption>
            {t(planNameKey(order.plan))} · {t(`billing.pay.${order.phase}`)}{" "}
            {order.paidUntil ? formatPlanDate(order.paidUntil, locale) : ""}
          </Caption>
          {order.ending && !(data.provider === "paddle" && order.phase === "past_due") ? (
            <Caption>{t("billing.pay.ending")}</Caption>
          ) : null}
          <div {...applyStyles(styles.actions)}>
            {order.url ? (
              <Button
                dense={!!player}
                disabled={busy}
                onClick={() => {
                  if (order.url) void openCheckout(data, order.url).catch(() => setFailed(true));
                }}
              >
                {t("billing.pay.resume")}
              </Button>
            ) : null}
            {order.canManage ? (
              <Button
                dense={!!player}
                disabled={busy}
                onClick={() => action.mutate({ action: "portal", orderId: order.id })}
              >
                {t("billing.pay.manage")}
              </Button>
            ) : null}
            <Button
              dense={!!player}
              variant="outline"
              disabled={busy}
              onClick={() => action.mutate({ action: "refresh", orderId: order.id })}
            >
              {t("billing.pay.refresh")}
            </Button>
            {confirm && order.canCancel && data.provider === "paddle" ? (
              <Caption>{t("billing.pay.paddleTiming")}</Caption>
            ) : null}
            {order.canCancel ? (
              <Button
                dense={!!player}
                variant="destructive"
                destructiveTrigger={!confirm}
                disabled={busy}
                onClick={() =>
                  confirm
                    ? action.mutate({ action: "cancel", orderId: order.id })
                    : setConfirm(true)
                }
              >
                {t(
                  !confirm
                    ? "billing.pay.cancel"
                    : data.provider === "paddle"
                      ? "billing.pay.confirmPaddle"
                      : "billing.pay.confirm",
                )}
              </Button>
            ) : null}
            {confirm ? (
              <Button dense={!!player} variant="outline" onClick={() => setConfirm(false)}>
                {t("billing.pay.keep")}
              </Button>
            ) : null}
          </div>
        </>
      ) : data?.provider && canBuy ? (
        <form
          {...applyStyles(styles.usageList)}
          onSubmit={(e) => {
            e.preventDefault();
            const button = e.nativeEvent instanceof SubmitEvent ? e.nativeEvent.submitter : null;
            if (
              button instanceof HTMLButtonElement &&
              (button.value === "pro" ||
                button.value === "league" ||
                button.value === "player_premium")
            )
              void checkout(button.value);
          }}
        >
          {needsCard ? (
            <>
              {fields.map((name) => (
                <Field key={name}>
                  <FieldLabel>{t(`billing.pay.${name}`)}</FieldLabel>
                  <Input
                    id={id + name}
                    type={name === "email" ? "email" : "text"}
                    required
                    minLength={name === "address" ? 5 : 2}
                    maxLength={name === "address" ? 100 : 50}
                    pattern={name === "phone_number" ? "[0-9]{6,15}" : undefined}
                    value={details[name]}
                    onChange={(e) => setDetails({ ...details, [name]: e.target.value })}
                  />
                </Field>
              ))}
            </>
          ) : null}
          <div {...applyStyles(styles.planLine)}>
            <TextLink render={<Link to="/terms" target="_blank" />}>
              {t("legal.nav.termsShort")}
            </TextLink>
            <TextLink render={<Link to="/privacy" target="_blank" />}>
              {t("legal.nav.privacyShort")}
            </TextLink>
            <TextLink render={<Link to="/refunds" target="_blank" />}>
              {t("legal.nav.refunds")}
            </TextLink>
          </div>
          <Field className={player ? playerStyles.consent : styles.planLine}>
            <Checkbox id={id + "terms"} checked={accepted} onCheckedChange={setAccepted} />
            <FieldLabel className={player ? playerStyles.consentCopy : undefined}>
              {CHECKOUT_CONSENT[locale]}
            </FieldLabel>
          </Field>
          <div {...applyStyles(styles.actions)}>
            {plans.map((plan) => (
              <Button
                key={plan}
                dense={!!player}
                className={player ? playerStyles.submit : styles.paymentAction}
                type="submit"
                value={plan}
                disabled={busy || !accepted || data.contactVerified === false}
              >
                {t("billing.pay.buy", {
                  plan: t(planNameKey(plan)),
                  price: MONTHLY_PRICE_USD[plan],
                })}
                {player ? <ArrowRightIcon size={16} aria-hidden /> : null}
              </Button>
            ))}
          </div>
        </form>
      ) : null}
      {data?.receipts.map((r) => (
        <Caption key={r.reference}>
          {formatPlanDate(r.paidAt, locale)} · {r.currency} {(r.amount / 100).toFixed(2)} ·{" "}
          {r.reference}
        </Caption>
      ))}
    </>
  );
  if (!renderPlayer) return controls;
  return renderPlayer({
    controls,
    status: data,
    loading: status.isPending && status.isFetching,
    busy: action.isPending,
    failed: status.isError || failed || action.isError,
    reset,
  });
}
