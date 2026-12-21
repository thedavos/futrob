import { type ReactNode, useId } from "react";
import { ArrowLeftIcon } from "@phosphor-icons/react";
import { applyStyles, Button, typography } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { styles } from "./plan-admin.styles.ts";

type Props = {
  readonly target: string;
  readonly action: string;
  readonly reason: string;
  readonly personal?: boolean;
  readonly destructive?: boolean;
  readonly pending: boolean;
  readonly disabled?: boolean;
  readonly onEdit: () => void;
  readonly onConfirm: () => void;
  readonly children?: ReactNode;
};

function focusHeading(heading: HTMLHeadingElement | null) {
  heading?.focus({ preventScroll: true });
}

/** Review is outside the edit form. Enter in a field cannot submit the change. */
export function PlanChangeReview({
  target,
  action,
  reason,
  personal,
  destructive,
  pending,
  disabled,
  onEdit,
  onConfirm,
  children,
}: Props) {
  const { t } = useI18n();
  const heading = useId();
  return (
    <section aria-labelledby={heading} {...applyStyles(styles.stack)}>
      <h3 id={heading} tabIndex={-1} ref={focusHeading} {...applyStyles(typography.title)}>
        {t("billing.admin.review.title")}
      </h3>
      <dl {...applyStyles(styles.summary)}>
        <div {...applyStyles(styles.fact)}>
          <dt {...applyStyles(styles.muted)}>
            {t(personal ? "plus.id" : "billing.admin.queue.organization")}
          </dt>
          <dd>{target}</dd>
        </div>
        <div {...applyStyles(styles.fact)}>
          <dt {...applyStyles(styles.muted)}>
            {t(personal ? "billing.admin.review.action" : "billing.admin.review.plan")}
          </dt>
          <dd>{action}</dd>
        </div>
        <div {...applyStyles(styles.fact)}>
          <dt {...applyStyles(styles.muted)}>{t("billing.admin.form.reason")}</dt>
          <dd>{reason}</dd>
        </div>
      </dl>
      {children}
      <div {...applyStyles(styles.footer)}>
        <Button dense type="button" disabled={pending} variant="ghost" onClick={onEdit}>
          <ArrowLeftIcon aria-hidden size={16} />
          {t("common.edit")}
        </Button>
        <Button
          dense
          type="button"
          disabled={pending || disabled}
          aria-busy={pending || undefined}
          variant={destructive ? "destructive" : "default"}
          onClick={onConfirm}
        >
          {t(personal ? "billing.admin.review.player" : "billing.admin.review.confirm")}
        </Button>
      </div>
    </section>
  );
}
