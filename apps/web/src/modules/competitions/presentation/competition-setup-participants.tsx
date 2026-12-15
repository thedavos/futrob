"use client";

import { useMemo, useState, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Badge,
  Card,
  CardContent,
  Field,
  FieldLabel,
  Input,
  Separator,
  typography,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import type { CompetitionEntryDto, TeamDto } from "@futrob/api-contracts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { SelectField, StepHeading } from "./competition-setup-fields.tsx";
import {
  InviteTeamButton,
  ParticipantRow,
  ParticipantsEmpty,
} from "./competition-setup-participant-parts.tsx";
import type { InviteTeamAction } from "./entry-invitations/use-competition-entry-invitations.tsx";

const STATUS_FILTERS = ["all", "approved", "pending", "rejected"] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];

const styles = stylex.create({
  headingRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: "1rem",
  },
  columns: {
    display: "grid",
    alignItems: "start",
    gap: "1rem",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [media.lg]: "minmax(0, 1.5fr) minmax(18rem, 0.85fr)",
    },
  },
  cardBody: {
    display: "grid",
    gap: "1.5rem",
    padding: {
      default: "1.25rem",
      [media.sm]: "2rem",
    },
  },
  filters: {
    display: "grid",
    gap: "0.75rem",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [media.sm]: "minmax(0, 1.4fr) minmax(12rem, 0.8fr)",
    },
  },
  list: {
    display: "grid",
  },
  header: {
    display: {
      default: "none",
      [media.md]: "grid",
    },
    gap: "0.75rem",
    paddingBottom: "0.5rem",
    color: colors.mutedForeground,
    gridTemplateColumns: {
      [media.md]: "minmax(0, 1.4fr) minmax(0, 1fr) auto auto",
    },
  },
  empty: {
    paddingBlock: "0.5rem",
    color: colors.mutedForeground,
  },
  facts: {
    display: "grid",
    gap: "0.75rem",
    margin: 0,
  },
  fact: {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: "1rem",
  },
  factLabel: {
    margin: 0,
    color: colors.mutedForeground,
  },
  factValue: {
    margin: 0,
    fontWeight: 600,
    textAlign: "end",
  },
  aside: {
    display: "grid",
    gap: "1.5rem",
  },
});

function isStatusFilter(value: string): value is StatusFilter {
  return STATUS_FILTERS.some((item) => item === value);
}

export function ParticipantsStep({
  teams,
  participants,
  clubs,
  clubsPending,
  capacity,
  platformLabel,
  gameEdition,
  onRemove,
  removingEntryId = null,
  disabled,
  invite = null,
  sentInvitations = null,
}: {
  teams: readonly TeamDto[];
  participants: readonly CompetitionEntryDto[];
  clubs: Readonly<Record<string, string>>;
  clubsPending: boolean;
  capacity: { readonly min: number; readonly max: number | null };
  platformLabel: string;
  gameEdition: string;
  onRemove: (id: string) => Promise<void>;
  removingEntryId?: string | null;
  disabled: boolean;
  /** Null when the actor cannot invite teams. */
  invite?: InviteTeamAction | null;
  sentInvitations?: ReactNode;
}) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const names = useMemo(() => new Map(teams.map((team) => [team.id, team.name])), [teams]);
  const approved = participants.filter((entry) => entry.status === "approved").length;
  const pending = participants.filter((entry) => entry.status === "pending").length;
  const rejected = participants.filter((entry) => entry.status === "rejected").length;
  const needle = query.trim().toLocaleLowerCase();
  const visible = participants.filter((entry) => {
    if (status !== "all" && entry.status !== status) return false;
    if (!needle) return true;
    const name = names.get(entry.teamId) ?? entry.teamId;
    return name.toLocaleLowerCase().includes(needle);
  });
  const minimumMet = approved >= capacity.min;

  return (
    <div {...applyStyles(styles.columns)}>
      <Card>
        <CardContent className={styles.cardBody}>
          <div {...applyStyles(styles.headingRow)}>
            <StepHeading
              badge={<Badge variant="neutral">{participants.length}</Badge>}
              copy={t("competitions.setup.participants.copy")}
              title={t("competitions.setup.participants.title")}
            />
            {invite && participants.length > 0 ? <InviteTeamButton invite={invite} /> : null}
          </div>
          {participants.length === 0 ? null : (
            <div {...applyStyles(styles.filters)}>
              <Field>
                <FieldLabel htmlFor="participant-search">
                  {t("competitions.setup.participants.search")}
                </FieldLabel>
                <Input
                  id="participant-search"
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t("competitions.setup.participants.search")}
                  value={query}
                />
              </Field>
              <SelectField
                disabled={false}
                id="participant-status"
                items={STATUS_FILTERS.map((value) => ({
                  value,
                  label: t(`competitions.setup.participants.filter.${value}`),
                }))}
                label={t("competitions.setup.participants.statusLabel")}
                onChange={(value) => {
                  if (isStatusFilter(value)) setStatus(value);
                }}
                value={status}
              />
            </div>
          )}
          {participants.length === 0 ? (
            <ParticipantsEmpty invite={invite} />
          ) : (
            <>
              <div {...applyStyles(styles.list)}>
                <div {...applyStyles(typography.caption, styles.header)}>
                  <span>{t("competitions.setup.participants.column.team")}</span>
                  <span>{t("competitions.setup.participants.column.club")}</span>
                  <span>{t("competitions.setup.participants.statusLabel")}</span>
                  <span />
                </div>
                {visible.length === 0 ? (
                  <p {...applyStyles(typography.caption, styles.empty)}>
                    {t("competitions.setup.participants.noMatch")}
                  </p>
                ) : (
                  visible.map((entry) => (
                    <ParticipantRow
                      club={clubs[entry.teamId]}
                      clubsPending={clubsPending}
                      disabled={disabled}
                      entry={entry}
                      key={entry.id}
                      name={names.get(entry.teamId) ?? entry.teamId}
                      onRemove={onRemove}
                      removing={removingEntryId === entry.id}
                    />
                  ))
                )}
              </div>
              <p {...applyStyles(typography.caption, styles.factLabel)}>
                {t("competitions.setup.review.teamCount", { count: participants.length })}
              </p>
            </>
          )}
          {sentInvitations}
        </CardContent>
      </Card>
      <Card>
        <CardContent className={styles.cardBody}>
          <div {...applyStyles(styles.aside)}>
            <div {...applyStyles(styles.aside)}>
              <StepHeading title={t("competitions.setup.participants.summary")} />
              <dl {...applyStyles(styles.facts)}>
                <Fact
                  label={t("competitions.setup.participants.confirmed")}
                  value={String(approved)}
                />
                <Fact
                  label={t("competitions.setup.participants.filter.pending")}
                  value={String(pending)}
                />
                <Fact
                  label={t("competitions.setup.participants.filter.rejected")}
                  value={String(rejected)}
                />
                <Fact
                  label={t("competitions.setup.participants.minimum")}
                  value={String(capacity.min)}
                />
                <Fact
                  label={t("competitions.setup.participants.maximum")}
                  value={
                    capacity.max === null
                      ? t("competitions.form.maxTeams.placeholder")
                      : String(capacity.max)
                  }
                />
              </dl>
              <p {...applyStyles(typography.caption, styles.factLabel)}>
                {minimumMet
                  ? t("competitions.setup.participants.minimumMet")
                  : t("competitions.setup.participants.missing", {
                      count: capacity.min - approved,
                    })}
              </p>
            </div>
            <Separator />
            <div {...applyStyles(styles.aside)}>
              <StepHeading
                copy={`${platformLabel} · ${gameEdition}`}
                title={t("competitions.setup.participants.eaTitle")}
              />
              <p {...applyStyles(typography.caption, styles.factLabel)}>
                {t("competitions.setup.participants.eaNote")}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function Fact({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <div {...applyStyles(styles.fact)}>
      <dt {...applyStyles(typography.caption, styles.factLabel)}>{label}</dt>
      <dd {...applyStyles(styles.factValue)}>{value}</dd>
    </div>
  );
}
