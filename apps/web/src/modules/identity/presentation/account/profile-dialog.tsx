import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import {
  AdaptiveDialog,
  AdaptiveDialogBody,
  AdaptiveDialogContent,
  AdaptiveDialogDescription,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
  type AdaptiveDialogContentProps,
} from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { ProfileContent, useProfileStates, type ProfileStates } from "./profile-content.tsx";

const styles = stylex.create({
  popup: { maxWidth: { default: "none", [media.md]: "36rem" } },
  body: { display: "flex", flexDirection: "column", gap: "2rem" },
});

type ProfileDialogProps = {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Runs when a shortcut navigates away, before the overlay closes. */
  readonly onNavigate?: () => void;
  readonly finalFocus?: AdaptiveDialogContentProps["finalFocus"];
};

/** Profile from the account menu: the content of `/player/profile`, without leaving the page. */
export function ProfileDialog(props: ProfileDialogProps) {
  return (
    <ProfileDialogFrame {...props}>
      {/* Mounted only while open, so the profile queries never run behind a closed menu. */}
      <ConnectedProfileContent onNavigate={() => navigateAway(props)} />
    </ProfileDialogFrame>
  );
}

/** The overlay with fixed states instead of the live queries, for stories and tests. */
export function ProfileDialogView({
  identity,
  accounts,
  ...props
}: ProfileDialogProps & ProfileStates) {
  return (
    <ProfileDialogFrame {...props}>
      <ProfileContent
        accounts={accounts}
        identity={identity}
        onNavigate={() => navigateAway(props)}
      />
    </ProfileDialogFrame>
  );
}

function ProfileDialogFrame({
  open,
  onOpenChange,
  finalFocus,
  children,
}: ProfileDialogProps & { readonly children: ReactNode }) {
  const { t } = useI18n();
  return (
    <AdaptiveDialog onOpenChange={onOpenChange} open={open}>
      <AdaptiveDialogContent
        closeLabel={t("account.close")}
        className={styles.popup}
        finalFocus={finalFocus}
      >
        <AdaptiveDialogHeader>
          <AdaptiveDialogTitle>{t("profile.title")}</AdaptiveDialogTitle>
          <AdaptiveDialogDescription>{t("profile.description")}</AdaptiveDialogDescription>
        </AdaptiveDialogHeader>
        <AdaptiveDialogBody className={styles.body}>{children}</AdaptiveDialogBody>
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}

function ConnectedProfileContent({ onNavigate }: { readonly onNavigate: () => void }) {
  return <ProfileContent {...useProfileStates()} onNavigate={onNavigate} />;
}

function navigateAway({ onNavigate, onOpenChange }: ProfileDialogProps) {
  onNavigate?.();
  onOpenChange(false);
}
