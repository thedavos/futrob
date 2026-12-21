import { useState } from "react";
import { Link } from "@tanstack/react-router";
import type { ListPlanRequestsResponse, OrganizationPlanKey } from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  CheckIcon,
  InfoIcon,
  WarningCircleIcon,
  XIcon,
} from "@phosphor-icons/react";
import {
  useToast,
  Alert,
  AlertDescription,
  applyStyles,
  Button,
  Caption,
  ChoiceGroup,
  ChoiceGroupItem,
  Field,
  FieldLabel,
  Input,
  TextLink,
  typography,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { useAssignPlanMutation } from "./billing-queries.ts";
import { isOrganizationPlanKey, PLAN_ORDER, planNameKey } from "./plan-copy.ts";
import { PlanChangeReview } from "./plan-change-review.tsx";
import { styles } from "./plan-admin.styles.ts";

type Requests = ListPlanRequestsResponse["requests"];
type RequestRow = Requests[number];
export function AssignmentEditor({
  id,
  request,
  requests,
  assign,
  onClose,
  onSuccess,
}: {
  readonly id: string;
  readonly request?: RequestRow;
  readonly requests: Requests;
  readonly assign: ReturnType<typeof useAssignPlanMutation>;
  readonly onClose: () => void;
  readonly onSuccess: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const [organizationId, setOrganizationId] = useState(request?.organizationId ?? "");
  const [plan, setPlan] = useState<OrganizationPlanKey>(request?.planKey ?? "pro");
  const [reason, setReason] = useState("");
  const [review, setReview] = useState(false);
  const target = organizationId.trim();
  const match = request ?? requests.find((r) => r.organizationId === target);
  const different = match && match.planKey !== plan;
  const status = assign.error instanceof FutrobApiError ? assign.error.status : 0;
  const notice = (
    <div {...applyStyles(styles.notice, typography.caption)}>
      {different ? <WarningCircleIcon size={16} aria-hidden /> : <InfoIcon size={16} aria-hidden />}
      <span>
        {t(plan === "free" ? "billing.admin.review.free" : "billing.admin.review.payment")}
        {different && (
          <strong {...applyStyles(styles.warning)}>
            {" "}
            {t("billing.admin.review.different", { plan: t(planNameKey(match.planKey)) })}
          </strong>
        )}
      </span>
    </div>
  );
  const canReview = Boolean(target && reason.trim());
  return (
    <div id={id} {...applyStyles(styles.panel)}>
      {review ? (
        <PlanChangeReview
          target={match ? match.organizationName + " · " + target : target}
          action={t(planNameKey(plan))}
          reason={reason.trim()}
          pending={assign.isPending}
          onEdit={() => {
            assign.reset();
            setReview(false);
          }}
          onConfirm={() =>
            assign.mutate(
              {
                organizationId: target,
                planKey: plan,
                reason: reason.trim(),
                state: { status: "active" },
              },
              {
                onSuccess: (data) => {
                  onSuccess();
                  toast.show({
                    id: "admin-plan-assigned",
                    variant: "success",
                    title: t("billing.admin.form.success", {
                      organizationId: data.organizationId,
                      plan: t(planNameKey(plan)),
                    }),
                  });
                },
              },
            )
          }
        >
          {notice}
          {assign.isError && (
            <Alert variant="destructive">
              <AlertDescription>
                {t(
                  status === 403
                    ? "billing.admin.form.forbidden"
                    : status === 404
                      ? "billing.admin.form.notFound"
                      : "billing.admin.form.error",
                )}
              </AlertDescription>
            </Alert>
          )}
        </PlanChangeReview>
      ) : (
        <form
          {...applyStyles(styles.stack)}
          onSubmit={(event) => {
            event.preventDefault();
            if (canReview) setReview(true);
          }}
        >
          {request ? (
            <div {...applyStyles(styles.footer)}>
              <Caption>{request.organizationId}</Caption>
              <TextLink
                text="caption"
                className={styles.link}
                render={
                  <Link
                    to="/orgs/$orgId/settings/plan"
                    params={{ orgId: request.organizationId }}
                  />
                }
              >
                {t("pages.organization.plan.title")}
                <ArrowUpRightIcon size={14} aria-hidden />
              </TextLink>
            </div>
          ) : (
            <div {...applyStyles(styles.footer)}>
              <h2 {...applyStyles(typography.title)}>{t("billing.admin.form.title")}</h2>
              <Button
                dense
                type="button"
                size="icon"
                variant="ghost"
                aria-label={t("common.close")}
                onClick={onClose}
              >
                <XIcon size={16} aria-hidden />
              </Button>
            </div>
          )}
          <div {...applyStyles(styles.fields)}>
            {!request && (
              <Field>
                <FieldLabel htmlFor={id + "-org"}>
                  {t("billing.admin.form.organizationId")}
                </FieldLabel>
                <Input
                  dense
                  autoComplete="off"
                  id={id + "-org"}
                  required
                  value={organizationId}
                  onChange={(event) => setOrganizationId(event.target.value)}
                />
              </Field>
            )}
            <fieldset {...applyStyles(styles.planField)}>
              <legend {...applyStyles(typography.label, styles.legend)}>
                {t("billing.admin.review.plan")}
              </legend>
              <ChoiceGroup
                className={styles.options}
                aria-label={t("billing.admin.review.plan")}
                value={plan}
                onValueChange={(value) => {
                  if (isOrganizationPlanKey(value)) setPlan(value);
                }}
              >
                {PLAN_ORDER.map((key) => (
                  <ChoiceGroupItem
                    key={key}
                    value={key}
                    dense
                    appearance="pill"
                    className={styles.choice}
                  >
                    {plan === key && <CheckIcon aria-hidden size={14} />}
                    {t(planNameKey(key))}
                  </ChoiceGroupItem>
                ))}
              </ChoiceGroup>
            </fieldset>
            <Field>
              <FieldLabel htmlFor={id + "-reason"}>{t("billing.admin.form.reason")}</FieldLabel>
              <Input
                dense
                autoComplete="off"
                required
                id={id + "-reason"}
                maxLength={500}
                placeholder={t("billing.admin.form.reasonHint")}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
          </div>
          <div {...applyStyles(styles.footer)}>
            {notice}
            <Button dense type="submit" disabled={!canReview}>
              {t("billing.admin.review.title")}
              <ArrowRightIcon size={16} aria-hidden />
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
