"use client";

import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import {
  AdaptiveDialog,
  AdaptiveDialogBody,
  AdaptiveDialogContent,
  AdaptiveDialogDescription,
  AdaptiveDialogFooter,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
  applyStyles,
  Button,
  typography,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { CheckIcon, CaretRightIcon } from "@phosphor-icons/react";
import stadium from "@/assets/landing-stadium.webp";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { InvitationExpiry } from "@/shared/presentation/invitation-section.tsx";
import { StatusBadge } from "@/shared/presentation/status/status-badge.tsx";
import type { InvitationInboxViewItem } from "./invitation-inbox-model.ts";

const wide = "@container (min-width: 40rem)";
const styles = stylex.create({
  hero: {
    position: "relative",
    isolation: "isolate",
    backgroundColor: colors.sidebar,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    borderRadius: "var(--corner-2xl)",
    overflow: "hidden",
    display: "grid",
    gap: "1rem",
    padding: { default: "1rem", [wide]: "1.625rem" },
    overflowWrap: "anywhere",
  },
  photo: {
    position: "absolute",
    zIndex: -1,
    inset: 0,
    height: "100%",
    width: "100%",
    objectFit: "cover",
    objectPosition: "center 46%",
    maskImage: {
      default: "linear-gradient(95deg,transparent,rgba(0,0,0,.36))",
      [wide]: "linear-gradient(90deg,transparent 5%,rgba(0,0,0,.15) 38%,rgba(0,0,0,.8) 70%,black)",
    },
  },
  meta: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "0.75rem",
    color: colors.mutedForeground,
  },
  club: {
    display: "flex",
    alignItems: "center",
    gap: { default: "0.75rem", [wide]: "1rem" },
    maxWidth: { default: "100%", [wide]: "52%" },
  },
  crest: {
    height: { default: "3.25rem", [wide]: "4rem" },
    width: { default: "3.25rem", [wide]: "4rem" },
  },
  name: {
    marginBottom: "0.25rem",
    fontSize: { default: "var(--text-xl)", [wide]: "var(--text-2xl)" },
  },
  message: {
    margin: 0,
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 3,
    overflow: "hidden",
    maxWidth: { default: "100%", [wide]: "min(52%, 56ch)" },
  },
  actions: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    columnGap: "0.5rem",
    rowGap: "0.25rem",
    marginTop: "0.375rem",
  },
  choice: {
    paddingLeft: { default: "0.5rem", "@container (min-width: 19rem)": "1rem" },
    paddingRight: { default: "0.5rem", "@container (min-width: 19rem)": "1rem" },
  },
  check: { display: { default: "none", "@container (min-width: 19rem)": "block" } },
  details: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.375rem",
    minHeight: "var(--control-height-touch)",
    color: colors.foreground,
    cursor: "pointer",
    paddingInline: { default: 0, [wide]: "0.75rem" },
    textDecorationLine: { default: "none", ":hover": "underline" },
  },
  facts: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,9rem),1fr))",
    gap: "1rem",
    margin: 0,
    overflowWrap: "anywhere",
  },
  muted: { color: colors.mutedForeground },
  value: { margin: 0, marginTop: "0.25rem" },
  quote: { margin: 0, marginTop: "1rem", overflowWrap: "anywhere", whiteSpace: "pre-wrap" },
  dialogTitle: { overflowWrap: "anywhere" },
  status: { marginBottom: "1rem" },
});

type Action = "accept" | "decline";
export type InvitationSelection = { readonly id: string; readonly view: "details" | Action };
type InvitationResponse = {
  readonly busy: boolean;
  readonly respond: (id: string, action: Action) => void;
};

function ResponseActions({
  busy,
  onChoose,
  featured = false,
}: {
  readonly busy: boolean;
  readonly featured?: boolean;
  readonly onChoose: (action: Action) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <Button
        dense={!featured}
        aria-haspopup={featured ? "dialog" : undefined}
        className={featured ? styles.choice : undefined}
        disabled={busy}
        onClick={() => onChoose("accept")}
      >
        <CheckIcon aria-hidden size={16} {...applyStyles(featured && styles.check)} />
        {t("player.invitations.detail.acceptAction")}
      </Button>
      <Button
        dense={!featured}
        disabled={busy}
        aria-haspopup={featured ? "dialog" : undefined}
        className={featured ? styles.choice : undefined}
        onClick={() => onChoose("decline")}
        aria-label={t("player.invitations.detail.declineAction")}
        variant="outline"
      >
        {t("player.invitations.decline")}
      </Button>
    </>
  );
}

export function FeaturedInvitation({
  item,
  now,
  busy,
  onOpen,
}: {
  readonly item: InvitationInboxViewItem;
  readonly now: Date;
  readonly busy: boolean;
  readonly onOpen: (selection: InvitationSelection) => void;
}) {
  const { locale, t } = useI18n();
  const open = (view: InvitationSelection["view"]) => onOpen({ id: item.invitationId, view });
  return (
    <section
      aria-label={t("player.invitations.detail.ariaLabel", { club: item.clubName })}
      {...applyStyles(styles.hero)}
    >
      <img alt="" data-outline="none" src={stadium} {...applyStyles(styles.photo)} />
      <div {...applyStyles(typography.caption, styles.meta)}>
        <InvitationExpiry expiresAt={item.expiresAt} now={now} />
        {item.receivedLabel}
      </div>
      <div {...applyStyles(styles.club)}>
        <ClubCrestAvatar className={styles.crest} imageUrl={item.crestUrl} name={item.clubName} />
        <div>
          <h2 {...applyStyles(typography.heading, styles.name)}>{item.clubName}</h2>
          <p {...applyStyles(typography.body)}>
            {t("player.invitations.offer", {
              name: item.invitedByName,
              role: item.offeredRoleLabel.toLocaleLowerCase(locale),
            })}
          </p>
        </div>
      </div>
      {item.message ? (
        <blockquote {...applyStyles(typography.body, styles.message)}>«{item.message}»</blockquote>
      ) : null}
      <div {...applyStyles(styles.actions)}>
        <ResponseActions featured busy={busy} onChoose={open} />
        <button
          type="button"
          aria-haspopup="dialog"
          {...applyStyles(typography.label, styles.details)}
          onClick={() => open("details")}
        >
          {t("player.invitations.open")}
          <CaretRightIcon aria-hidden size={16} />
        </button>
      </div>
    </section>
  );
}

export function InvitationDetailDialog({
  item,
  initialView,
  onClose,
  response,
}: {
  readonly item: InvitationInboxViewItem;
  readonly initialView: InvitationSelection["view"];
  readonly onClose: () => void;
  readonly response: InvitationResponse;
}) {
  const { t } = useI18n();
  const [view, setView] = useState(initialView);
  const pending = item.displayStatus === "pending";
  const club = item.clubName;
  const details = view === "details" || !pending;
  const facts = [
    [
      t("player.invitations.detail.invitedBy"),
      [item.invitedByName, item.invitedByRoleLabel].filter(Boolean).join(" · "),
    ],
    [t("player.invitations.detail.recipient"), item.recipientLabel],
    [t("player.invitations.detail.offeredRole"), item.offeredRoleLabel],
    [t("player.invitations.detail.expiresAt"), item.expiresLabel],
  ];
  return (
    <AdaptiveDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <AdaptiveDialogContent closeLabel={t("common.close")}>
        <AdaptiveDialogHeader>
          <AdaptiveDialogTitle className={styles.dialogTitle}>
            {details
              ? t("player.invitations.detail.ariaLabel", { club })
              : view === "accept"
                ? t("player.invitations.confirmAccept", { club })
                : t("player.invitations.confirmDecline", { club })}
          </AdaptiveDialogTitle>
          <AdaptiveDialogDescription>
            {details
              ? item.receivedLabel
              : view === "accept"
                ? t("player.invitations.detail.acceptNote", { club })
                : t("player.invitations.declineNote")}
          </AdaptiveDialogDescription>
        </AdaptiveDialogHeader>
        {details ? (
          <AdaptiveDialogBody>
            <StatusBadge
              className={styles.status}
              domain="invitation"
              status={item.displayStatus}
            />
            <dl {...applyStyles(styles.facts)}>
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt {...applyStyles(typography.caption, styles.muted)}>{label}</dt>
                  <dd {...applyStyles(typography.body, styles.value)}>{value}</dd>
                </div>
              ))}
            </dl>
            {item.message ? (
              <div {...applyStyles(styles.quote)}>
                <p {...applyStyles(typography.label)}>
                  {t("player.invitations.detail.captainMessage")}
                </p>
                <blockquote {...applyStyles(typography.body, styles.value)}>
                  {item.message}
                </blockquote>
              </div>
            ) : null}
          </AdaptiveDialogBody>
        ) : null}
        {pending ? (
          <AdaptiveDialogFooter>
            {view === "details" ? (
              <ResponseActions busy={response.busy} onChoose={setView} />
            ) : (
              <>
                <Button dense variant="outline" onClick={onClose}>
                  {t("common.cancel")}
                </Button>
                <Button
                  dense
                  variant={view === "accept" ? "default" : "destructive"}
                  disabled={response.busy}
                  onClick={() => {
                    response.respond(item.invitationId, view);
                    onClose();
                  }}
                >
                  {view === "accept"
                    ? t("player.invitations.detail.acceptAction")
                    : t("player.invitations.detail.declineAction")}
                </Button>
              </>
            )}
          </AdaptiveDialogFooter>
        ) : null}
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}
