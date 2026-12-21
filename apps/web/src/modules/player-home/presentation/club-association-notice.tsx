import { Link } from "@tanstack/react-router";
import { ArrowRightIcon, XIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { Alert, AlertDescription, AlertTitle, Button } from "@futrob/ui";
import { NoticeAction, NoticeRow } from "@/shared/presentation/action-notice.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

const styles = stylex.create({
  standalone: { marginBottom: "1rem" },
  title: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.375rem",
  },
  dismiss: { marginBlock: "-0.375rem", marginRight: "-0.625rem" },
});

/**
 * Onboarding finished without the club because the provider did not answer. The profile is
 * ready; the player can add the club later from the context selector or Game data.
 */
export function ClubAssociationNotice({
  onDismiss,
  embedded,
}: {
  readonly onDismiss: () => void;
  readonly embedded?: boolean;
}) {
  const { t } = useI18n();
  return (
    <Alert className={embedded ? undefined : styles.standalone} variant="warning">
      <AlertTitle className={styles.title}>
        {t("player.home.clubAssociationFailed.title")}
        <Button
          aria-label={t("player.home.clubAssociationFailed.dismiss")}
          className={styles.dismiss}
          onClick={onDismiss}
          size="icon"
          variant="ghost"
        >
          <XIcon aria-hidden="true" />
        </Button>
      </AlertTitle>
      <NoticeRow>
        <AlertDescription>{t("player.home.clubAssociationFailed.description")}</AlertDescription>
        <NoticeAction role="link" render={<Link to="/player/game-accounts" />}>
          {t("player.home.clubAssociationFailed.action")}
          <ArrowRightIcon aria-hidden size={16} />
        </NoticeAction>
      </NoticeRow>
    </Alert>
  );
}
