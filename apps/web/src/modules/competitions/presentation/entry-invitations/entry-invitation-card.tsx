"use client";

import type { ReactNode } from "react";
import type { EntryInvitationPreviewDto, GamePlatformDto } from "@futrob/api-contracts";
import { applyStyles, PageHeaderTitle, Skeleton, typography } from "@futrob/ui";
import {
  ChatCircleTextIcon,
  ClockIcon,
  GameControllerIcon,
  TicketIcon,
} from "@phosphor-icons/react";
import cup from "@/assets/landing-cup.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { styles } from "./entry-invitation.styles.ts";

export function EntryInvitationLoading() {
  const { t } = useI18n();
  return (
    <div
      aria-busy="true"
      aria-label={t("competitions.entryInvitation.loading")}
      {...applyStyles(styles.frame)}
    >
      <div {...applyStyles(styles.card)}>
        <div {...applyStyles(styles.cover)}>
          <div {...applyStyles(styles.stadium)}>
            <Skeleton {...applyStyles(styles.skeletonLine)} />
            <Skeleton {...applyStyles(styles.skeletonLine)} />
          </div>
        </div>
        <div {...applyStyles(styles.panel)}>
          <Skeleton {...applyStyles(styles.skeletonLine)} />
          <Skeleton {...applyStyles(styles.skeletonBlock)} />
          <Skeleton {...applyStyles(styles.skeletonBlock)} />
        </div>
      </div>
    </div>
  );
}

export function EntryInvitationCard({
  competition,
  platformLabel,
  invitation,
  children,
}: {
  readonly competition: Pick<
    EntryInvitationPreviewDto["competition"],
    "name" | "organizationName" | "platform" | "gameEdition"
  >;
  readonly platformLabel: (platform: GamePlatformDto) => string;
  readonly invitation?: EntryInvitationPreviewDto["invitation"];
  readonly children: ReactNode;
}) {
  const { t, locale } = useI18n();
  const expiresAt = invitation?.channel === "directed" ? invitation.expiresAt : null;
  return (
    <div {...applyStyles(styles.frame)}>
      <section {...applyStyles(styles.card)}>
        <header {...applyStyles(styles.cover)}>
          <div {...applyStyles(styles.stadium)}>
            <img src={cup} alt="" data-outline="none" {...applyStyles(styles.cup)} />
            <div {...applyStyles(styles.identity)}>
              <span {...applyStyles(typography.caption, styles.line, styles.accent)}>
                <TicketIcon size={16} aria-hidden />
                {t("competitions.entryInvitation.eyebrow")}
              </span>
              <PageHeaderTitle>{competition.name}</PageHeaderTitle>
              <p {...applyStyles(typography.body, styles.muted)}>
                {t("competitions.entryInvitation.organizer", {
                  name: competition.organizationName,
                })}
              </p>
            </div>
            <div {...applyStyles(typography.caption, styles.line)}>
              <GameControllerIcon size={16} aria-hidden />
              {competition.gameEdition && <span>{competition.gameEdition} ·</span>}
              <span>{platformLabel(competition.platform)}</span>
            </div>
            {expiresAt && (
              <time
                dateTime={expiresAt}
                {...applyStyles(typography.caption, styles.line, styles.muted)}
              >
                <ClockIcon size={16} aria-hidden />
                {t("competitions.entryInvitation.deadline", {
                  date: getDateTimeFormat(locale, {
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  }).format(new Date(expiresAt)),
                })}
              </time>
            )}
          </div>
          {invitation?.message && (
            <div {...applyStyles(styles.message)}>
              <ChatCircleTextIcon
                aria-hidden
                size={18}
                {...applyStyles(styles.messageIcon, styles.muted)}
              />
              <div {...applyStyles(styles.stack)}>
                <span {...applyStyles(typography.label)}>{competition.organizationName}</span>
                <blockquote {...applyStyles(typography.body, styles.quote)}>
                  {invitation.message}
                </blockquote>
              </div>
            </div>
          )}
        </header>
        <div {...applyStyles(styles.panel)}>{children}</div>
      </section>
    </div>
  );
}
