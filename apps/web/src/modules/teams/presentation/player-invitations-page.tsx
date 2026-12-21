"use client";

import { FilterSearch } from "@/shared/presentation/filters/filter-search.tsx";
import { useId, useState } from "react";
import { Link } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { compareByTime } from "@futrob/shared-kernel";
import {
  Alert,
  AlertDescription,
  applyStyles,
  LoadingIndicator,
  Button,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateTitle,
  PageHeader,
  PageHeaderActions,
  PageHeaderTitle,
  Skeleton,
  Tabs,
  TabsContent,
  TabsCount,
  TabsList,
  TabsTrigger,
} from "@futrob/ui";

import { ClockCounterClockwiseIcon, EnvelopeSimpleIcon, TicketIcon } from "@phosphor-icons/react";
import { useExpiryRefresh } from "@/shared/presentation/use-expiry-refresh.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { useMyEntryInvitationsQuery } from "@/modules/competitions/presentation/entry-invitation-queries.ts";
import {
  MyEntryInvitationsList,
  pendingEntryInvitations,
} from "@/modules/competitions/presentation/entry-invitations/my-entry-invitations.tsx";
import {
  FeaturedInvitation,
  InvitationDetailDialog,
  type InvitationSelection,
} from "./invitation-detail-card.tsx";
import { matchesInvitationSearch, toInvitationViewItem } from "./invitation-inbox-model.ts";
import { InvitationListCard } from "./invitation-list-card.tsx";
import {
  useMyRosterInvitationsQuery,
  useRespondToRosterInvitationMutation,
} from "./player-queries.ts";

const wide = "@container (min-width: 40rem)";
const styles = stylex.create({
  main: { containerType: "inline-size", width: "100%", minWidth: 0 },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: "0.5rem",
    marginBottom: "0.75rem",
  },
  redeem: {
    paddingLeft: { default: "0.625rem", [wide]: "1rem" },
    paddingRight: { default: "0.625rem", [wide]: "1rem" },
  },
  ticket: { display: { default: "none", "@container (min-width: 19rem)": "block" } },
  tools: {
    display: "flex",
    flexDirection: { default: "column", [wide]: "row" },
    gap: "0.75rem",
    justifyContent: "space-between",
    alignItems: { default: "stretch", [wide]: "center" },
  },
  list: { width: { default: "100%", [wide]: "fit-content" } },
  search: { width: { default: "100%", [wide]: "17.5rem" } },
  panel: { display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: "1.5rem" },
  skeleton: { height: "5rem", borderRadius: "var(--corner-2xl)" },
  skeletonHero: { height: "16rem" },
});

function RedeemCode({ primary = false }: { readonly primary?: boolean }) {
  const { t } = useI18n();
  return (
    <Button
      dense={primary}
      role="link"
      className={styles.redeem}
      variant={primary ? "default" : "outline"}
      render={<Link to="/invitations/accept" state={{ invitationSource: "invitations" }} />}
    >
      <TicketIcon aria-hidden size={18} {...applyStyles(!primary && styles.ticket)} />
      {t("player.invitations.redeem")}
    </Button>
  );
}

function EmptyInbox({
  history,
  onHistory,
}: {
  readonly history: boolean;
  readonly onHistory: () => void;
}) {
  const { t } = useI18n();
  const titleId = useId();
  return (
    <EmptyState visual={history ? ClockCounterClockwiseIcon : TicketIcon} aria-labelledby={titleId}>
      <EmptyStateCopy>
        <EmptyStateTitle id={titleId}>
          {t(history ? "player.invitations.history.empty.title" : "player.invitations.empty.title")}
        </EmptyStateTitle>
        <EmptyStateDescription>
          {t(
            history
              ? "player.invitations.history.empty.subtitle"
              : "player.invitations.empty.subtitle",
          )}
        </EmptyStateDescription>
      </EmptyStateCopy>
      {!history ? (
        <EmptyStateActions>
          <RedeemCode primary />
          <Button dense onClick={onHistory} variant="ghost">
            {t("player.home.cta.viewHistory")}
          </Button>
        </EmptyStateActions>
      ) : null}
    </EmptyState>
  );
}

export function PlayerInvitationsPage() {
  const { locale, t } = useI18n();
  const teams = useMyRosterInvitationsQuery();
  const competitions = useMyEntryInvitationsQuery();
  const mutation = useRespondToRosterInvitationMutation();
  const [history, setHistory] = useState(false);
  const [search, setSearch] = useState("");
  const [selection, setSelection] = useState<InvitationSelection | null>(null);
  const now = new Date();
  const items = (teams.isSuccess ? teams.data.invitations : []).map((dto) =>
    toInvitationViewItem(dto, now, locale, t),
  );
  const pending = items
    .filter((item) => item.displayStatus === "pending")
    .sort(compareByTime((item) => item.expiresAt));
  const entries = pendingEntryInvitations(
    competitions.isSuccess ? competitions.data.invitations : [],
    now,
  );
  const count = pending.length + entries.length;
  useExpiryRefresh(now, entries, pending[0]?.expiresAt);
  const source = history ? items.filter((item) => item.displayStatus !== "pending") : pending;
  const matches = matchesInvitationSearch(search, locale);
  const visible = source.filter((item) => matches(item.clubName) || matches(item.invitedByName));
  const visibleEntries = history ? [] : entries.filter((item) => matches(item.competition.name));
  const featured = history ? undefined : visible[0];
  const selected = visible.find((item) => item.invitationId === selection?.id);
  const loaded = teams.isSuccess && (history || competitions.isSuccess);
  const empty = loaded && (history ? source.length === 0 : count === 0);
  const canSearch = source.length > 0 || (!history && entries.length > 0);
  const noMatches = loaded && !empty && !visible.length && !visibleEntries.length;
  const changeTab = (isHistory: boolean) => {
    setHistory(isHistory);
    setSearch("");
    setSelection(null);
  };
  const panel = (
    <section aria-label={t("player.invitations.list.ariaLabel")} {...applyStyles(styles.panel)}>
      {teams.isPending || (!history && competitions.isPending) ? (
        <LoadingIndicator label={t("player.invitations.loading")} />
      ) : null}
      {teams.isError ? (
        <RetryAlert
          message={t("player.invitations.error")}
          retry={() => void teams.refetch()}
          t={t}
        />
      ) : null}
      {teams.isPending ? (
        <Skeleton {...applyStyles(styles.skeleton, !history && styles.skeletonHero)} />
      ) : null}
      {featured ? (
        <FeaturedInvitation
          item={featured}
          now={now}
          busy={mutation.isPending}
          onOpen={setSelection}
        />
      ) : null}
      <InvitationListCard
        items={featured ? visible.slice(1) : visible}
        now={now}
        onOpen={setSelection}
      />
      {!history && competitions.isError ? (
        <RetryAlert
          message={t("player.invitations.competitions.error")}
          retry={() => void competitions.refetch()}
          t={t}
        />
      ) : null}
      {!history && competitions.isPending ? <Skeleton {...applyStyles(styles.skeleton)} /> : null}
      <MyEntryInvitationsList invitations={visibleEntries} now={now} />
      {empty ? <EmptyInbox history={history} onHistory={() => changeTab(true)} /> : null}
      {noMatches ? (
        <EmptyState visual="filtered">
          <div role="status">
            <EmptyStateTitle>{t("player.invitations.list.emptySearch")}</EmptyStateTitle>
          </div>
          <Button dense variant="outline" onClick={() => setSearch("")}>
            {t("player.invitations.clear")}
          </Button>
        </EmptyState>
      ) : null}
    </section>
  );
  return (
    <main {...applyStyles(styles.main)}>
      <PageHeader className={styles.header}>
        <PageHeaderTitle>{t("player.invitations.title")}</PageHeaderTitle>
        {history || !empty ? (
          <PageHeaderActions>
            <RedeemCode />
          </PageHeaderActions>
        ) : null}
      </PageHeader>
      <Tabs
        variant="pills"
        value={history ? "history" : "pending"}
        onValueChange={(value) => changeTab(value === "history")}
      >
        <div {...applyStyles(styles.tools)}>
          <TabsList aria-label={t("player.invitations.title")} className={styles.list}>
            <TabsTrigger value="pending">
              <EnvelopeSimpleIcon aria-hidden size={16} />
              {t("player.home.invitations.pendingTitle")}
              {teams.isSuccess && competitions.isSuccess ? <TabsCount>{count}</TabsCount> : null}
            </TabsTrigger>
            <TabsTrigger value="history">
              <ClockCounterClockwiseIcon aria-hidden size={16} />
              {t("player.invitations.tab.history")}
            </TabsTrigger>
          </TabsList>
          {canSearch ? (
            <div {...applyStyles(styles.search)}>
              <FilterSearch
                label={t("player.invitations.list.searchLabel")}
                value={search}
                onValueChange={setSearch}
              />
            </div>
          ) : null}
        </div>
        {mutation.isError ? (
          <Alert variant="destructive">
            <AlertDescription>{t("player.invitations.detail.respondError")}</AlertDescription>
          </Alert>
        ) : null}
        <TabsContent value="pending">{history ? null : panel}</TabsContent>
        <TabsContent value="history">{history ? panel : null}</TabsContent>
      </Tabs>
      {selected && selection ? (
        <InvitationDetailDialog
          key={selected.invitationId}
          item={selected}
          initialView={selection.view}
          onClose={() => setSelection(null)}
          response={{
            busy: mutation.isPending,
            respond: (invitationId, action) => mutation.mutate({ invitationId, action }),
          }}
        />
      ) : null}
    </main>
  );
}
