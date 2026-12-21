"use client";

import { useId, useState, useRef } from "react";
import { Link } from "@tanstack/react-router";
import {
  BroadcastIcon,
  CaretDownIcon,
  ClockIcon,
  CompassIcon,
  GearSixIcon,
  TrophyIcon,
} from "@phosphor-icons/react";
import type { CompetitionExploreListingDto, CompetitionStatusDto } from "@futrob/api-contracts";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Button,
  Caption,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Switch,
  Text,
  TextLink,
} from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { organizationCompetitionStatusLabel } from "@/modules/organizations/presentation/organization-home-copy.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  CompetitionLifecycleCard,
  LifecycleConfirmDialog,
  type ConfirmedAction,
  type CompetitionLifecycleControl,
} from "./competition-lifecycle-card.tsx";
import { OverviewPublishingBodySkeleton } from "./competition-overview-skeleton.tsx";
import { overviewLayout } from "./competition-overview.styles.ts";

const styles = stylex.create({
  control: {
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
    minWidth: 0,
    flex: "1 1 20rem",
    minHeight: "2.75rem",
  },
  state: {
    color: colors.primary,
    display: "flex",
    alignItems: "center",
    gap: "0.25rem",
    fontWeight: 500,
  },
  compass: { flexShrink: 0, color: colors.primary },
  label: { cursor: "pointer" },
  error: { color: colors.danger },
  manage: { marginInlineStart: { default: "auto", [media.maxSm]: "2rem" } },
  caret: { transform: { default: null, ":is([aria-expanded=true] *)": "rotate(180deg)" } },
  popup: {
    width: "min(22rem, calc(100vw - 2rem))",
  },
  body: {
    paddingBottom: "0.375rem",
  },
  meta: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem",
    flexWrap: "wrap",
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    borderTopStyle: "solid",
    marginTop: "0.875rem",
    paddingTop: "0.375rem",
  },
  zone: { display: "inline-flex", alignItems: "center", gap: "0.375rem", overflowWrap: "anywhere" },
});

export interface ExploreListingControl {
  readonly value: CompetitionExploreListingDto;
  readonly saving: boolean;
  readonly failed: boolean;
  readonly onChange: (next: CompetitionExploreListingDto) => void;
}

function ExploreSwitch({
  control,
  status,
}: {
  readonly control: ExploreListingControl;
  readonly status: CompetitionStatusDto | null;
}) {
  const { t } = useI18n();
  const switchId = useId();
  const descriptionId = useId();
  const listed = control.value === "listed";
  const help =
    status === "draft"
      ? t("competition.overview.exploreListing.draft")
      : !listed
        ? t("competition.overview.exploreListing.unlisted")
        : status === "registration"
          ? t("competition.overview.exploreListing.registration")
          : t("competition.overview.exploreListing.listed");
  return (
    <div {...applyStyles(styles.control)}>
      <CompassIcon aria-hidden size={20} {...applyStyles(styles.compass)} />
      <div {...applyStyles(overviewLayout.copy)}>
        <label htmlFor={switchId} {...applyStyles(styles.label)}>
          <Text look="label" tone="default">
            {t("competition.overview.exploreListing.label")}
          </Text>
        </label>
        <Caption as="p" id={descriptionId} aria-live="polite">
          {control.saving ? t("competition.overview.exploreListing.saving") : help}
        </Caption>
        {control.failed ? (
          <Caption as="p" role="alert" {...applyStyles(styles.error)}>
            {t("competition.overview.exploreListing.error")}
          </Caption>
        ) : null}
      </div>
      <Switch
        id={switchId}
        checked={listed}
        disabled={control.saving}
        aria-describedby={descriptionId}
        onCheckedChange={(checked) => control.onChange(checked ? "listed" : "unlisted")}
      />
    </div>
  );
}

export function CompetitionExploreListingCard({
  competitionId,
  control,
  organizationId,
  pending,
  status,
  lifecycle,
  timeZone,
}: {
  readonly competitionId: string;
  readonly control: ExploreListingControl | null;
  readonly organizationId: string;
  readonly pending: boolean;
  readonly status: CompetitionStatusDto | null;
  readonly lifecycle: CompetitionLifecycleControl | null;
  readonly timeZone: string | null;
}) {
  const { t } = useI18n();
  const manage = useRef<HTMLButtonElement>(null);
  const [overlay, setOverlay] = useState<"menu" | ConfirmedAction | null>(null);
  if (pending) return <OverviewPublishingBodySkeleton />;
  return (
    <section
      aria-label={t("competition.overview.publishing.title")}
      {...applyStyles(overviewLayout.visibility)}
    >
      {control ? <ExploreSwitch control={control} status={status} /> : null}
      <Popover
        mobileSheet
        open={overlay === "menu"}
        onOpenChange={(open) =>
          setOverlay((current) => (open ? "menu" : current === "menu" ? null : current))
        }
      >
        <PopoverTrigger
          ref={manage}
          render={<Button dense className={styles.manage} variant="outline" />}
        >
          <GearSixIcon aria-hidden />
          {t("competition.overview.manage")}
          <CaretDownIcon aria-hidden {...applyStyles(styles.caret)} />
        </PopoverTrigger>
        <PopoverContent
          finalFocus={overlay === null ? manage : false}
          align="end"
          className={styles.popup}
          bodyClassName={styles.body}
          header={{
            title: lifecycle?.name ?? t("competition.overview.manage"),
            subtitle: lifecycle && (
              <Caption className={styles.state}>
                <BroadcastIcon aria-hidden size={14} />
                {organizationCompetitionStatusLabel(lifecycle.status, t)}
              </Caption>
            ),
            icon: <TrophyIcon size={18} aria-hidden />,
            closeLabel: t("common.close"),
          }}
          aria-label={t("competition.overview.manage")}
        >
          {lifecycle ? (
            <CompetitionLifecycleCard control={lifecycle} onConfirm={setOverlay} />
          ) : null}
          <div {...applyStyles(styles.meta, lifecycle !== null && styles.divider)}>
            {timeZone ? (
              <Caption as="span" className={styles.zone}>
                <ClockIcon aria-hidden size={16} />
                {timeZone}
              </Caption>
            ) : null}
            <TextLink
              standalone
              text="caption"
              render={
                <Link
                  params={{ orgId: organizationId, competitionId }}
                  to="/orgs/$orgId/competitions/$competitionId/rules"
                />
              }
            >
              {t("competition.overview.publishing.rules")}
            </TextLink>
          </div>
        </PopoverContent>
      </Popover>
      {lifecycle ? (
        <LifecycleConfirmDialog
          action={overlay === "menu" ? null : overlay}
          control={lifecycle}
          finalFocus={manage}
          onClose={() => setOverlay(null)}
        />
      ) : null}
    </section>
  );
}
