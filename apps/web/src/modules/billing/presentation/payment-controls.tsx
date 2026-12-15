import { Link } from "@tanstack/react-router";
import { type ReactNode, useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CHECKOUT_CONSENT, CHECKOUT_VERSION, MONTHLY_PRICE_USD } from "@futrob/billing";
import type { PaymentStatus, PaymentCommandInput, RequestablePlanKey } from "@futrob/api-contracts";
import {
  Button,
  TextLink,
  Caption,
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
import { tokenize, openHostedPayment } from "./checkout.ts";

const fields = [
  "first_name",
  "last_name",
  "email",
  "address",
  "address_city",
  "phone_number",
] as const;
export function PaymentControls({
  organizationId,
  manual,
  comparison,
}: {
  organizationId: string;
  manual: ReactNode;
  comparison: ReactNode;
}) {
  const { t, locale } = useI18n();
  const id = useId();
  const [country, setCountry] = useState("PE");
  const [accepted, setAccepted] = useState(false);
  const [details, setDetails] = useState({
    first_name: "",
    last_name: "",
    email: "",
    address: "",
    address_city: "",
    phone_number: "",
  });
  const [failed, setFailed] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const client = useQueryClient();
  const status = useQuery<PaymentStatus>({
    queryKey: queryKeys.billing.paymentStatus(organizationId, country),
    enabled: /^[A-Z]{2}$/.test(country),
    refetchInterval: (query) => (query.state.data?.order?.phase === "pending" ? 15000 : false),
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await browserSdkClient().billing.payment(
        organizationId,
        { action: "status", country },
        { signal },
      );
      if (!("order" in result)) throw new Error("Invalid checkout response");
      if (result.order?.phase === "active" || result.order?.phase === "past_due")
        void client.invalidateQueries({ queryKey: queryKeys.billing.plan(organizationId) });
      return result;
    },
  });
  // A failed refresh cannot confirm whether manual requests or checkout are available.
  const data = status.isError ? undefined : status.data;
  const order = data?.order;
  const action = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: async (command: PaymentCommandInput) => {
      const result = await browserSdkClient().billing.payment(organizationId, command);
      if (data && "url" in result && result.url) {
        if (command.action === "portal") window.location.assign(result.url);
        else await openHostedPayment(data, result.url);
      }
    },
    onSettled: async () => {
      setConfirm(false);
      await Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.billing.payments(organizationId) }),
        client.invalidateQueries({ queryKey: queryKeys.billing.plan(organizationId) }),
        client.invalidateQueries({ queryKey: queryKeys.billing.planRequests() }),
      ]);
    },
  });
  const checkout = async (plan: RequestablePlanKey) => {
    setFailed(false);
    if (!accepted) return;
    const consent = { accepted: true as const, locale, version: CHECKOUT_VERSION };
    if (data?.provider !== "culqi") {
      action.mutate({ action: "checkout", plan, country, ...consent });
      return;
    }
    if (!accepted || !data.publicKey) return;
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
    } catch {
      setFailed(true);
    }
  };
  if (data && !data.enabled) return manual;
  const busy = action.isPending || status.isFetching;
  const needsCard = data?.provider === "culqi";
  return (
    <>
      {!order ? (
        <Field>
          <FieldLabel htmlFor={id}>{t("billing.pay.country")}</FieldLabel>
          <Input
            id={id}
            maxLength={2}
            disabled={action.isPending}
            value={country}
            onChange={(e) => {
              setAccepted(false);
              setCountry(e.target.value.toUpperCase());
            }}
          />
        </Field>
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
      {data?.provider && !order && data.contactVerified === false ? (
        <Alert variant="warning">
          <AlertDescription>{t("billing.disputes.verified")}</AlertDescription>
        </Alert>
      ) : null}
      {data && !data.provider ? <Caption>{t("billing.pay.unavailable")}</Caption> : null}
      {data?.provider ? (
        <Caption>
          {t("billing.pay.via", {
            provider: { stripe: "Stripe", paddle: "Paddle", culqi: "Culqi" }[data.provider],
          })}
        </Caption>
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
                disabled={busy}
                onClick={() => {
                  if (order.url)
                    void openHostedPayment(data, order.url).catch(() => setFailed(true));
                }}
              >
                {t("billing.pay.resume")}
              </Button>
            ) : null}
            {order.canManage ? (
              <Button
                disabled={busy}
                onClick={() => action.mutate({ action: "portal", orderId: order.id })}
              >
                {t("billing.pay.manage")}
              </Button>
            ) : null}
            <Button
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
                variant="destructive"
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
              <Button variant="outline" onClick={() => setConfirm(false)}>
                {t("billing.pay.keep")}
              </Button>
            ) : null}
          </div>
        </>
      ) : data?.provider ? (
        <form
          {...applyStyles(styles.usageList)}
          onSubmit={(e) => {
            e.preventDefault();
            const button = e.nativeEvent instanceof SubmitEvent ? e.nativeEvent.submitter : null;
            if (
              button instanceof HTMLButtonElement &&
              (button.value === "pro" || button.value === "league")
            )
              void checkout(button.value);
          }}
        >
          {needsCard ? (
            <>
              {fields.map((name) => (
                <Field key={name}>
                  <FieldLabel htmlFor={id + name}>{t(`billing.pay.${name}`)}</FieldLabel>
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
              {t("legal.nav.terms")}
            </TextLink>
            <TextLink render={<Link to="/privacy" target="_blank" />}>
              {t("legal.nav.privacy")}
            </TextLink>
            <TextLink render={<Link to="/refunds" target="_blank" />}>
              {t("legal.nav.refunds")}
            </TextLink>
          </div>
          <Field className={styles.planLine}>
            <Checkbox id={id + "terms"} checked={accepted} onCheckedChange={setAccepted} />
            <FieldLabel htmlFor={id + "terms"}>{CHECKOUT_CONSENT[locale]}</FieldLabel>
          </Field>
          <div {...applyStyles(styles.actions)}>
            {(["pro", "league"] as const).map((plan) => (
              <Button
                key={plan}
                type="submit"
                value={plan}
                disabled={busy || !accepted || data.contactVerified === false}
              >
                {t("billing.pay.buy", {
                  plan: t(planNameKey(plan)),
                  price: MONTHLY_PRICE_USD[plan],
                })}
              </Button>
            ))}
          </div>
        </form>
      ) : null}
      {data && !data.provider ? manual : comparison}
      {data?.receipts.map((r) => (
        <Caption key={r.reference}>
          {formatPlanDate(r.paidAt, locale)} · {r.currency} {(r.amount / 100).toFixed(2)} ·{" "}
          {r.reference}
        </Caption>
      ))}
    </>
  );
}
