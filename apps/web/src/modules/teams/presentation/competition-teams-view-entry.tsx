import * as stylex from "@stylexjs/stylex";
import { applyStyles, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { CheckCircleIcon, ClockCountdownIcon, XCircleIcon } from "@phosphor-icons/react";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

const styles = stylex.create({
  status: { display: "inline-flex", alignItems: "center", gap: "0.25rem" },
  approved: { color: colors.success },
  rejected: { color: colors.danger },
  pending: { color: colors.warning },
});
const icons = { approved: CheckCircleIcon, pending: ClockCountdownIcon, rejected: XCircleIcon };

export function EntryBadge({ status }: Readonly<{ status: keyof typeof icons }>) {
  const { t } = useI18n();
  const Icon = icons[status];
  return (
    <span {...applyStyles(typography.caption, styles.status, styles[status])}>
      <Icon aria-hidden="true" size={15} />
      {t(`competition.teams.status.${status}`)}
    </span>
  );
}
