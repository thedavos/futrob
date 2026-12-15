import type { ActivityFilter, OrganizationActivityFilter } from "./activity-filters.ts";
import { useMemo, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from "@tanstack/react-router";
import { expect, userEvent, within } from "storybook/test";
import * as stylex from "@stylexjs/stylex";
import type { UnsubscribeEmailResponse } from "@futrob/api-contracts";
import { applyProps } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  ACTIVITY_STORY_NOW,
  manyActivities,
  organizationActivityFixture,
  personalPendingFixture,
} from "./activity.fixtures.ts";
import {
  OrganizationActivityPageView,
  type OrganizationActivityPageState,
} from "./organization-activity-page.tsx";
import {
  OrganizationRecentActivityView,
  PlayerRecentActivityView,
  type OrganizationRecentActivityState,
} from "./organization-recent-activity.tsx";
import { PendingQueueView, type PendingQueueState } from "./shell-pending-queue.tsx";
import { EmailUnsubscribePage } from "./email-unsubscribe-page.tsx";

const styles = stylex.create({
  page: {
    width: "min(56rem, 100vw - 2rem)",
    backgroundColor: colors.background,
    padding: "1.5rem",
  },
  narrow: {
    width: 390,
    padding: "1rem",
  },
  card: { width: "min(40rem, 92vw)" },
  sidebar: {
    width: "16rem",
    borderRadius: "var(--corner-lg)",
    backgroundColor: colors.sidebar,
    padding: "0.5rem",
  },
});

function Harness({
  children,
  locale = "es",
}: {
  readonly children: ReactNode;
  readonly locale?: "en" | "es";
}) {
  const router = useMemo(() => {
    const rootRoute = createRootRoute({ component: () => children });
    return createRouter({
      routeTree: rootRoute,
      history: createMemoryHistory({ initialEntries: ["/"] }),
    });
  }, [children]);
  return (
    <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
      <RouterProvider router={router} />
    </I18nProvider>
  );
}

const noop = () => undefined;

function RecentActivity({
  state,
  personal = false,
}: {
  readonly state: OrganizationRecentActivityState;
  readonly personal?: boolean;
}) {
  return (
    <Harness>
      <div {...applyProps(undefined, undefined, styles.card)}>
        {personal ? (
          <PlayerRecentActivityView now={ACTIVITY_STORY_NOW} state={state} />
        ) : (
          <OrganizationRecentActivityView
            now={ACTIVITY_STORY_NOW}
            organizationId="org-1"
            state={state}
          />
        )}
      </div>
    </Harness>
  );
}

function FeedPage({
  state,
  personal = false,
  locale,
  narrow = false,
  initialOrgFilter = "all",
}: {
  readonly state: OrganizationActivityPageState;
  readonly personal?: boolean;
  readonly locale?: "es" | "en";
  readonly narrow?: boolean;
  readonly initialOrgFilter?: OrganizationActivityFilter;
}) {
  return (
    <Harness locale={locale}>
      <div {...applyProps(undefined, undefined, styles.page, narrow && styles.narrow)}>
        <FeedContent initialOrgFilter={initialOrgFilter} personal={personal} state={state} />
      </div>
    </Harness>
  );
}

function FeedContent({
  state,
  personal,
  initialOrgFilter,
}: {
  readonly state: OrganizationActivityPageState;
  readonly personal: boolean;
  readonly initialOrgFilter: OrganizationActivityFilter;
}) {
  const [filter, onFilterChange] = useState<ActivityFilter>("all");
  const [orgFilter, onOrgFilterChange] = useState<OrganizationActivityFilter>(initialOrgFilter);
  return (
    <OrganizationActivityPageView
      organization={
        personal
          ? undefined
          : { organizationId: "org-1", filter: orgFilter, onFilterChange: onOrgFilterChange }
      }
      player={personal ? { filter, onFilterChange } : undefined}
      now={ACTIVITY_STORY_NOW}
      state={state}
    />
  );
}

function Queue({ state }: { readonly state: PendingQueueState }) {
  return (
    <Harness>
      <div {...applyProps(undefined, undefined, styles.sidebar)}>
        <PendingQueueView now={ACTIVITY_STORY_NOW} state={state} />
      </div>
    </Harness>
  );
}

const meta = {
  title: "Product/Notifications/Activity",
  parameters: { layout: "centered" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const RecentActivityAllKinds: Story = {
  name: "Recent activity / All kinds",
  parameters: { a11y: { test: "error" } },
  render: () => (
    <RecentActivity state={{ status: "success", activities: organizationActivityFixture }} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Competición publicada")).toBeVisible();
    await expect(canvas.getByText("Resolver disputa")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Ver toda la actividad" })).toBeVisible();
  },
};

export const RecentActivityCapped: Story = {
  name: "Recent activity / Ten of many",
  render: () => <RecentActivity state={{ status: "success", activities: manyActivities(14) }} />,
  play: async ({ canvasElement }) => {
    const list = await within(canvasElement).findByRole("list", { name: "Actividad reciente" });
    await expect(within(list).getAllByRole("listitem")).toHaveLength(10);
  },
};

export const RecentActivityEmpty: Story = {
  name: "Recent activity / Empty",
  render: () => <RecentActivity state={{ status: "success", activities: [] }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(/Todavía no hay actividad/)).toBeVisible();
    await expect(canvas.queryByRole("link", { name: "Ver toda la actividad" })).toBeNull();
  },
};

export const RecentActivityLoading: Story = {
  name: "Recent activity / Loading",
  render: () => <RecentActivity state={{ status: "pending" }} />,
};

export const RecentActivityError: Story = {
  name: "Recent activity / Error",
  render: () => <RecentActivity state={{ status: "error", retry: noop }} />,
};

export const FeedWithMore: Story = {
  name: "Feed page / With more",
  parameters: { layout: "fullscreen", a11y: { test: "error" } },
  render: () => (
    <FeedPage
      state={{
        status: "success",
        activities: organizationActivityFixture,
        hasMore: true,
        loadingMore: false,
        loadMore: noop,
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("tab", { name: "Requieren acción" })).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "Hoy" })).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "Ayer" })).toBeVisible();
    await userEvent.click(canvas.getByRole("tab", { name: "Requieren acción" }));
    await expect(canvas.getByRole("tab", { name: "Requieren acción" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(await canvas.findByText("Resolver disputa")).toBeVisible();
    await expect(canvas.queryByText("Competición publicada")).toBeNull();
    await userEvent.click(canvas.getByRole("tab", { name: "Inscripciones" }));
    await expect(await canvas.findByText("Revisar inscripción")).toBeVisible();
  },
};

export const FeedNarrow: Story = {
  name: "Feed page / Narrow 390",
  parameters: { layout: "fullscreen", a11y: { test: "error" } },
  render: () => (
    <FeedPage
      narrow
      state={{
        status: "success",
        activities: organizationActivityFixture,
        hasMore: true,
        loadingMore: false,
        loadMore: noop,
      }}
    />
  ),
};

export const FeedEnglishFilteredEmpty: Story = {
  name: "Feed page / Action empty (EN)",
  parameters: { layout: "fullscreen", a11y: { test: "error" } },
  render: () => (
    <FeedPage
      initialOrgFilter="action"
      locale="en"
      state={{
        status: "success",
        activities: organizationActivityFixture.filter((item) => !item.requiresAction),
        hasMore: false,
        loadingMore: false,
        loadMore: noop,
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("No pending actions")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "View all activity" }));
    await expect(canvas.getByRole("tab", { name: "All" })).toHaveFocus();
  },
};

export const FeedLoadingMore: Story = {
  name: "Feed page / Loading more",
  parameters: { layout: "fullscreen" },
  render: () => (
    <FeedPage
      state={{
        status: "success",
        activities: organizationActivityFixture,
        hasMore: true,
        loadingMore: true,
        loadMore: noop,
      }}
    />
  ),
};

export const FeedEmpty: Story = {
  name: "Feed page / Empty",
  parameters: { layout: "fullscreen" },
  render: () => (
    <FeedPage
      state={{
        status: "success",
        activities: [],
        hasMore: false,
        loadingMore: false,
        loadMore: noop,
      }}
    />
  ),
};

export const FeedForbidden: Story = {
  name: "Feed page / Forbidden",
  parameters: { layout: "fullscreen" },
  render: () => <FeedPage state={{ status: "forbidden" }} />,
};

export const FeedLoading: Story = {
  name: "Feed page / Loading",
  parameters: { layout: "fullscreen" },
  render: () => <FeedPage state={{ status: "pending" }} />,
};

export const FeedError: Story = {
  name: "Feed page / Error",
  parameters: { layout: "fullscreen" },
  render: () => <FeedPage state={{ status: "error", retry: noop }} />,
};

export const PendingOrganization: Story = {
  name: "Sidebar pending / Organization",
  render: () => (
    <Queue
      state={{
        status: "success",
        activities: organizationActivityFixture.filter(
          (row) => row.status === "open" && row.requiresAction,
        ),
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Resolver disputa")).toBeVisible();
    await expect(canvas.queryByText("Competición publicada")).toBeNull();
  },
};

export const PendingPersonal: Story = {
  name: "Sidebar pending / Personal",
  render: () => <Queue state={{ status: "success", activities: personalPendingFixture }} />,
};

export const PendingEmpty: Story = {
  name: "Sidebar pending / Empty",
  render: () => <Queue state={{ status: "success", activities: [] }} />,
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText("Nada por ahora")).toBeVisible();
  },
};

export const PendingLoading: Story = {
  name: "Sidebar pending / Loading",
  render: () => <Queue state={{ status: "pending" }} />,
};

export const PendingError: Story = {
  name: "Sidebar pending / Error",
  render: () => <Queue state={{ status: "error", retry: noop }} />,
};

const unsubscribed = async (): Promise<UnsubscribeEmailResponse> => ({ nonCriticalEmail: false });

function Unsubscribe({
  token,
  unsubscribe,
}: {
  readonly token: string | null;
  readonly unsubscribe: (token: string) => Promise<UnsubscribeEmailResponse>;
}) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { mutations: { retry: false } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <Harness>
        <div {...applyProps(styles.card)}>
          <EmailUnsubscribePage token={token} unsubscribe={unsubscribe} />
        </div>
      </Harness>
    </QueryClientProvider>
  );
}

export const EmailUnsubscribeConfirm: Story = {
  render: () => <Unsubscribe token="tok-story" unsubscribe={unsubscribed} />,
};

export const EmailUnsubscribeInvalidLink: Story = {
  render: () => <Unsubscribe token={null} unsubscribe={unsubscribed} />,
};

export const PlayerRecentActivity: Story = {
  name: "Player activity / Recent",
  render: () => (
    <RecentActivity personal state={{ status: "success", activities: personalPendingFixture }} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("link", { name: "Ver toda la actividad" }),
    ).toHaveAttribute("href", "/player/activity");
    await expect(canvas.getByText("Responder invitación")).toBeVisible();
  },
};

export const PlayerActivityEmpty: Story = {
  name: "Player activity / Empty",
  render: () => (
    <FeedPage
      personal
      state={{
        status: "success",
        activities: [],
        hasMore: false,
        loadingMore: false,
        loadMore: noop,
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(
        "Aquí verás tus invitaciones y la actividad de los equipos que representas.",
      ),
    ).toBeVisible();
  },
};

export const PlayerActivityFull: Story = {
  name: "Player activity / Full feed",
  render: () => (
    <FeedPage
      personal
      state={{
        status: "success",
        activities: personalPendingFixture,
        hasMore: true,
        loadingMore: false,
        loadMore: noop,
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const all = await canvas.findByRole("tab", { name: "Todas" });
    await expect(canvas.getByRole("heading", { name: "Hoy" })).toBeVisible();
    all.focus();
    await userEvent.keyboard("{ArrowRight}{Enter}");
    await expect(canvas.getByRole("tab", { name: "Partidos" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(canvas.queryByText("Responder invitación")).toBeNull();
    await expect(canvas.getByRole("link", { name: /Confirmar selección/ })).toHaveAttribute(
      "href",
      "/orgs/org-1/competitions/cmp-1/encounters/enc-1?from=player-matches",
    );
    await userEvent.click(canvas.getByRole("tab", { name: "Invitaciones" }));
    await expect(canvas.getByRole("link", { name: /Responder invitación/ })).toHaveAttribute(
      "href",
      "/invitations",
    );
  },
};

export const PlayerActivityEnglish: Story = {
  name: "Player activity / Filtered empty (EN)",
  render: () => (
    <FeedPage
      locale="en"
      personal
      state={{
        status: "success",
        activities: personalPendingFixture.slice(0, 1),
        hasMore: false,
        loadingMore: false,
        loadMore: noop,
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("tab", { name: "Invitations" }));
    await userEvent.click(canvas.getByRole("button", { name: "View all activity" }));
    await expect(canvas.getByRole("tab", { name: "All" })).toHaveFocus();
  },
};
