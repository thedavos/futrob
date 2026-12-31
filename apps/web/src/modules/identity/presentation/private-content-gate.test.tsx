// @vitest-environment jsdom

import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { SESSION_REVALIDATE_INTERVAL_MS } from "./private-content-gate.tsx";
import {
  DEFAULT_QUERY_STALE_TIME_MS,
  createAppQueryClient,
} from "@/shared/presentation/query/create-query-client.ts";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";

type User = { readonly id: string; readonly name: string };

const ANA: User = { id: "user-ana", name: "Ana Ruiz" };
const BRUNO: User = { id: "user-bruno", name: "Bruno Díaz" };

type Hold = { readonly promise: Promise<void>; readonly resolve: () => void };

function hold(): Hold {
  let resolve = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** The browser's shared cookie jar: every tab reads the same session. */
let sessionUser: User | null;
let sessionStatus: number;
let heldSession: Hold | null;
let heldPrivateRead: Hold | null;
let visibility: DocumentVisibilityState;
let closeTab: (() => void) | undefined;
/** Session reads the server hasn't answered yet. */
let sessionReads: Set<Promise<Response>>;
let sessionChecks: number;
/** `/api/v1` reads the shell sent, by path. */
let shellReads: string[];
/** This tab's clock, which only moves when a test moves it. */
let now: number;
const clock = { now: () => new Date(now) };

async function answerSession(): Promise<Response> {
  const held = heldSession;
  heldSession = null;
  await held?.promise;
  if (sessionStatus !== 200) return Response.json({}, { status: sessionStatus });
  const user = sessionUser;
  return Response.json(
    user ? { user: { ...user, email: `${user.id}@futrob.test` }, session: { id: "s" } } : null,
  );
}

function serve() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
      if (url.pathname === "/api/auth/get-session") {
        sessionChecks++;
        const signal = init?.signal ?? (input instanceof Request ? input.signal : null);
        const read = signal
          ? Promise.race([
              answerSession(),
              new Promise<Response>((_, reject) => {
                signal.addEventListener("abort", () => reject(signal.reason), { once: true });
              }),
            ])
          : answerSession();
        sessionReads.add(read);
        try {
          return await read;
        } finally {
          sessionReads.delete(read);
        }
      }
      if (url.pathname === "/api/v1/players/me") {
        await heldPrivateRead?.promise;
        return Response.json({ name: sessionUser?.name });
      }
      const shellAnswer = SHELL_ANSWERS[url.pathname];
      if (shellAnswer) {
        shellReads.push(url.pathname);
        return Response.json(shellAnswer);
      }
      return new Response(null, { status: 404 });
    }),
  );
}

const ACTIVE = { deletion: { status: "active" }, blockers: [] };
const ONBOARDED = {
  completed: true,
  completedAt: "2026-09-01T00:00:00.000Z",
  version: 1,
  path: "player",
  currentStep: null,
};
const ORGANIZER_ACCESS = {
  actorId: "actor-ana",
  scope: { organizationId: "org-1" },
  roles: [],
  permissions: [
    { permission: ORGANIZATION_PERMISSION.update, allowed: true, decidedAt: "organization" },
  ],
  evaluatedAt: "2026-12-09T12:00:00.000Z",
};
const SHELL_ANSWERS: Readonly<Record<string, object>> = {
  "/api/v1/me/bootstrap": {
    deletion: ACTIVE,
    onboarding: ONBOARDED,
    preferences: { sidebarLayout: "navigation" },
    postAuthDestination: { kind: "personal" },
    memberships: [],
    accessibleCompetitions: [],
    organizationCompetitions: [],
    player: { profile: null, gameAccounts: [], externalClubs: [] },
    teams: { teams: [], activeRosterMembershipId: null },
    initialAccess: ORGANIZER_ACCESS,
  },
  "/api/v1/identity/account/deletion": ACTIVE,
  "/api/v1/identity/onboarding": ONBOARDED,
  "/api/v1/authorization/effective-access": ORGANIZER_ACCESS,
};

/** Private content: the signed-in player's name plus a draft only this tab holds. */
function PlayerSpace() {
  const me = useQuery({
    queryKey: ["players", "me"],
    queryFn: async () => {
      const response = await fetch("/api/v1/players/me");
      const body: { name: string } = await response.json();
      return body;
    },
  });
  const [note, setNote] = useState("");
  return (
    <section>
      {me.data ? <h1>{me.data.name}</h1> : <p>Cargando jugador…</p>}
      <input aria-label="Nota" value={note} onChange={(event) => setNote(event.target.value)} />
    </section>
  );
}

/** One browser tab: its own module graph (session store) and its own QueryClient. */
async function openTab(
  locale: Locale = "es",
  loadContent: () => Promise<ReactNode> = async () => <PlayerSpace />,
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  vi.resetModules();
  const [{ PrivateContentGate }, { I18nProvider }, { loadCatalog }, { AccessPendingHost }] =
    await Promise.all([
      import("./private-content-gate.tsx"),
      import("@/shared/presentation/i18n/i18n-provider.tsx"),
      import("@/shared/presentation/i18n/catalogs.ts"),
      import("@/shared/presentation/status-screen.tsx"),
    ]);
  await loadCatalog(locale);
  const content = await loadContent();
  closeTab = () => {
    queryClient.clear();
  };
  render(
    <QueryClientProvider client={queryClient}>
      <I18nProvider initialLocale={locale}>
        <AccessPendingHost initialMessage={null}>
          <PrivateContentGate clock={clock}>{content}</PrivateContentGate>
        </AccessPendingHost>
      </I18nProvider>
    </QueryClientProvider>,
  );
}

/** What `_app.tsx` mounts under the gate, reduced to the reads that decide what is shown. */
async function loadShell(): Promise<ReactNode> {
  const [
    { useMeBootstrapQuery, useOnboardingStatusQuery },
    { AccountDeletionGate },
    permissions,
    { AppToastProvider },
  ] = await Promise.all([
    import("./identity-queries.ts"),
    import("./account-deletion-gate.tsx"),
    import("@/shared/presentation/permissions/index.ts"),
    import("@/shared/presentation/app-toast-provider.tsx"),
  ]);
  const scope = { organizationId: "org-1" };
  function OrganizerSpace() {
    const onboarding = useOnboardingStatusQuery();
    const access = permissions.useCan(scope, ORGANIZATION_PERMISSION.update);
    return onboarding.data?.completed && access.allowed ? <h1>Ajustes de la liga</h1> : null;
  }
  function Shell() {
    const bootstrap = useMeBootstrapQuery(true, scope);
    if (bootstrap.isPending) return null;
    return (
      <AccountDeletionGate>
        <OrganizerSpace />
      </AccountDeletionGate>
    );
  }
  return (
    <AppToastProvider>
      <Shell />
    </AppToastProvider>
  );
}

function setVisibility(next: DocumentVisibilityState) {
  visibility = next;
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

/** Waits for every session read the server is answering, and for what the gate does with it. */
async function sessionReadsAnswered() {
  await act(async () => {
    while (sessionReads.size > 0) await Promise.allSettled([...sessionReads]);
  });
}

/** Leaves the tab, letting the check that starts on the way out finish. */
async function leaveTab() {
  setVisibility("hidden");
  await sessionReadsAnswered();
}

/**
 * Comes back to the tab and reports whose screen the first frame shows, `null` while still
 * covered: read as the browser dispatches `visibilitychange`, before any network answer.
 */
function comeBack(): { readonly firstFrameShows: string | null } {
  let firstFrameShows: string | null = null;
  const probe = () => {
    firstFrameShows = screen.queryByRole("heading")?.textContent ?? null;
  };
  document.addEventListener("visibilitychange", probe);
  try {
    setVisibility("visible");
  } finally {
    document.removeEventListener("visibilitychange", probe);
  }
  return { firstFrameShows };
}

/** Another tab changes who is signed in, and this tab never hears about it. */
async function anotherTabSignsIn(user: User | null) {
  const { changeIdentity } = await import("@/shared/presentation/query/identity-change.ts");
  // A suspended tab gets no message from the channel.
  const Channel = globalThis.BroadcastChannel;
  vi.stubGlobal(
    "BroadcastChannel",
    class {
      postMessage() {}
      close() {}
    },
  );
  try {
    await changeIdentity(new QueryClient(), async () => {
      sessionUser = user;
    });
  } finally {
    vi.stubGlobal("BroadcastChannel", Channel);
  }
}

/** Another tab, with its own QueryClient, signs in and announces it to every open tab. */
async function anotherTabSignsInAndAnnounces(user: User) {
  const { changeIdentity } = await import("@/shared/presentation/query/identity-change.ts");
  await changeIdentity(new QueryClient(), async () => {
    sessionUser = user;
  });
}

/** Another tab started signing someone in; its request hasn't answered yet. */
async function anotherTabStartsSigningIn() {
  const { beginIdentityChange } = await import("@/shared/presentation/query/identity-change.ts");
  return beginIdentityChange(new QueryClient(), clock);
}

/** Runs `end` and waits until its notice has reached every listener of this tab. */
async function refusalDelivered(end: () => void) {
  // Created after the gate's channel, so it hears the notice after the gate does.
  const probe = new BroadcastChannel("futrob:identity-changed");
  const delivered = new Promise<void>((resolve) => {
    probe.onmessage = () => resolve();
  });
  await act(async () => {
    end();
    await delivered;
  });
  probe.close();
}

/** The server ends the session (revoked elsewhere, expired); no tab of this browser knows. */
function serverRevokesSession() {
  sessionUser = null;
  sessionStatus = 401;
}

function holdNextSessionCheck(): () => Promise<void> {
  const held = hold();
  heldSession = held;
  return async () => {
    await act(async () => {
      held.resolve();
      await held.promise;
    });
    await sessionReadsAnswered();
  };
}

// Transform the tab's module graph once, so no test pays the cold import against its timeout.
beforeAll(async () => {
  await Promise.all([
    import("./private-content-gate.tsx"),
    import("@/shared/presentation/i18n/i18n-provider.tsx"),
    import("@/shared/presentation/query/identity-change.ts"),
  ]);
});

beforeEach(() => {
  sessionUser = ANA;
  sessionStatus = 200;
  heldSession = null;
  heldPrivateRead = null;
  sessionReads = new Set();
  sessionChecks = 0;
  shellReads = [];
  now = Date.UTC(2026, 11, 9, 12);
  localStorage.clear();
  visibility = "visible";
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => visibility,
  });
  serve();
});

afterEach(() => {
  heldPrivateRead?.resolve();
  // Nanostores unmounts the session store a second after its last listener leaves, and that
  // unmount removes Better Auth's window listeners. Run it now, while jsdom still exists.
  vi.useFakeTimers();
  try {
    cleanup();
    vi.runOnlyPendingTimers();
  } finally {
    vi.useRealTimers();
  }
  closeTab?.();
  closeTab = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the shell when the tab comes back", () => {
  it("re-reads deletion, onboarding and permissions without a second bootstrap", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now });
    await openTab("es", loadShell, createAppQueryClient());
    expect(await screen.findByRole("heading", { name: "Ajustes de la liga" })).toBeVisible();
    expect(shellReads).toEqual(["/api/v1/me/bootstrap"]);

    await leaveTab();
    vi.setSystemTime(now + DEFAULT_QUERY_STALE_TIME_MS + 1);
    comeBack();

    await waitFor(() =>
      expect(shellReads.slice(1).sort()).toEqual([
        "/api/v1/authorization/effective-access",
        "/api/v1/identity/account/deletion",
        "/api/v1/identity/onboarding",
      ]),
    );
    expect(screen.getByRole("heading", { name: "Ajustes de la liga" })).toBeVisible();
  });
});

describe("private content when the tab comes back", () => {
  it("gives the same user their screen back in the first frame, cache and draft included", async () => {
    await openTab("en");
    expect(await screen.findByRole("heading", { name: "Ana Ruiz" })).toBeVisible();
    await userEvent.type(screen.getByRole("textbox", { name: "Nota" }), "draft");
    screen.getByRole("textbox", { name: "Nota" }).blur();

    await leaveTab();
    // Hidden, the content is covered but nothing is announced.
    expect(screen.queryByRole("heading", { name: "Ana Ruiz" })).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();

    const checksBefore = sessionChecks;
    const { firstFrameShows } = comeBack();

    expect(firstFrameShows).toBe("Ana Ruiz");
    expect(screen.getByRole("heading", { name: "Ana Ruiz" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Nota" })).toHaveValue("draft");
    expect(screen.queryByText("Checking your session…")).toBeNull();
    // Checked on the way out moments ago: coming back asks nothing.
    expect(sessionChecks).toBe(checksBefore);
  });

  it("resumes the same draft after rapid returns using the one check still in flight", async () => {
    await openTab();
    await screen.findByRole("heading", { name: "Ana Ruiz" });
    const input = screen.getByRole("textbox");
    await userEvent.type(input, "draft");
    const checks = sessionChecks;
    const answer = holdNextSessionCheck();
    setVisibility("hidden");
    expect(comeBack().firstFrameShows).toBeNull();
    setVisibility("hidden");
    expect(comeBack().firstFrameShows).toBeNull();
    await answer();
    expect(sessionChecks - checks).toBe(1);
    expect(screen.queryByRole("status")).toBeNull();
    expect(input).toBeVisible();
    expect(input).toHaveValue("draft");
    expect(input).toHaveFocus();
  });

  it("checks again when another account signs in during the read started on hide", async () => {
    await openTab();
    await screen.findByRole("heading", { name: "Ana Ruiz" });
    const answerOriginal = holdNextSessionCheck();
    setVisibility("hidden");
    await anotherTabSignsIn(BRUNO);
    expect(comeBack().firstFrameShows).toBeNull();
    expect(await screen.findByRole("heading", { name: "Bruno Díaz" })).toBeVisible();
    await answerOriginal();
    expect(screen.queryByText("Ana Ruiz")).toBeNull();
    expect(screen.getByRole("heading", { name: "Bruno Díaz" })).toBeVisible();
  });

  it("allows retry without showing private data if the return check never answers", async () => {
    await openTab();
    await screen.findByRole("heading", { name: "Ana Ruiz" });
    await leaveTab();
    await anotherTabSignsIn(ANA);
    vi.useFakeTimers();
    const release = holdNextSessionCheck();
    try {
      comeBack();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
      });
      expect(screen.queryByRole("heading")).toBeNull();
      expect(screen.getByRole("alert")).toHaveTextContent("No se pudo verificar tu acceso");
    } finally {
      vi.useRealTimers();
      await release();
    }
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("heading", { name: "Ana Ruiz" })).toBeVisible();
  });

  it("covers the content in the same frame the tab is hidden", async () => {
    await openTab();
    expect(await screen.findByRole("heading", { name: "Ana Ruiz" })).toBeVisible();

    let hiddenFrameShows: string | null | undefined;
    const probe = () => {
      hiddenFrameShows = screen.queryByRole("heading")?.textContent ?? null;
    };
    document.addEventListener("visibilitychange", probe);
    setVisibility("hidden");
    document.removeEventListener("visibilitychange", probe);

    expect(hiddenFrameShows).toBeNull();
    await sessionReadsAnswered();
  });

  it("never shows the previous user's data after a tab it never heard from signed in someone else", async () => {
    await openTab();
    expect(await screen.findByRole("heading", { name: "Ana Ruiz" })).toBeVisible();
    await userEvent.type(screen.getByRole("textbox", { name: "Nota" }), "nota");

    await leaveTab();
    await anotherTabSignsIn(BRUNO);
    const answerSessionCheck = holdNextSessionCheck();
    const { firstFrameShows } = comeBack();

    expect(firstFrameShows).toBeNull();
    expect(screen.queryByRole("heading", { name: "Ana Ruiz" })).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Nota" })).toBeNull();
    expect(screen.getByText("Verificando tu sesión…")).toBeVisible();

    heldPrivateRead = hold();
    await answerSessionCheck();

    expect(await screen.findByText("Cargando jugador…")).toBeVisible();
    expect(screen.queryByText("Ana Ruiz")).toBeNull();
    expect(screen.getByRole("textbox", { name: "Nota" })).toHaveValue("");

    await act(async () => heldPrivateRead?.resolve());
    expect(await screen.findByRole("heading", { name: "Bruno Díaz" })).toBeVisible();
  });

  it("keeps the content hidden for the whole of another tab's sign-in, then shows who it signed in", async () => {
    await openTab();
    expect(await screen.findByRole("heading", { name: "Ana Ruiz" })).toBeVisible();

    await leaveTab();
    const signingIn = await anotherTabStartsSigningIn();
    const { firstFrameShows } = comeBack();

    expect(firstFrameShows).toBeNull();
    // The cookie hasn't moved yet and the server still answers Ana, but the answer may
    // predate the change: nothing opens until it ends.
    await sessionReadsAnswered();
    expect(screen.getByText("Verificando tu sesión…")).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Ana Ruiz" })).toBeNull();

    const answerAfterSignIn = holdNextSessionCheck();
    act(() => {
      sessionUser = BRUNO;
      signingIn.finish();
    });
    await answerAfterSignIn();

    expect(await screen.findByRole("heading", { name: "Bruno Díaz" })).toBeVisible();
    expect(screen.queryByText("Ana Ruiz")).toBeNull();
  });

  it("checks the session again once another tab's refused sign-in ends, then shows the screen", async () => {
    await openTab();
    expect(await screen.findByRole("heading", { name: "Ana Ruiz" })).toBeVisible();

    await leaveTab();
    const signingIn = await anotherTabStartsSigningIn();
    comeBack();
    await sessionReadsAnswered();
    expect(screen.queryByRole("heading", { name: "Ana Ruiz" })).toBeNull();

    const checks = sessionChecks;
    const answerAfterRefusal = holdNextSessionCheck();
    act(() => signingIn.finish({ changed: false }));

    expect(screen.queryByRole("heading", { name: "Ana Ruiz" })).toBeNull();
    await answerAfterRefusal();

    expect(await screen.findByRole("heading", { name: "Ana Ruiz" })).toBeVisible();
    expect(sessionChecks).toBe(checks + 1);
  });

  it("asks again at once when another tab's sign-in ended while the check was out", async () => {
    await openTab();
    expect(await screen.findByRole("heading", { name: "Ana Ruiz" })).toBeVisible();

    await leaveTab();
    const signingIn = await anotherTabStartsSigningIn();
    const checks = sessionChecks;
    const answerFirstCheck = holdNextSessionCheck();
    comeBack();

    // The refusal reaches this tab before it learns it has a change to wait for.
    await refusalDelivered(() => signingIn.finish({ changed: false }));
    await answerFirstCheck();

    // The check that overlapped the change, then one more right away, not after the timer.
    expect(sessionChecks).toBe(checks + 2);
    expect(await screen.findByRole("heading", { name: "Ana Ruiz" })).toBeVisible();
  });

  it("leaves a visible screen alone when another tab's sign-in is refused", async () => {
    await openTab();
    expect(await screen.findByRole("heading", { name: "Ana Ruiz" })).toBeVisible();
    const checks = sessionChecks;

    const signingIn = await anotherTabStartsSigningIn();
    act(() => signingIn.finish({ changed: false }));
    await anotherTabSignsInAndAnnounces(ANA);
    await sessionReadsAnswered();

    // Only the change that ended moved anything; the refused one asked nothing.
    expect(sessionChecks).toBe(checks + 1);
    expect(screen.getByRole("heading", { name: "Ana Ruiz" })).toBeVisible();
  });

  it("closes the screen and purges the cache when the background check finds the session revoked", async () => {
    await openTab();
    expect(await screen.findByRole("heading", { name: "Ana Ruiz" })).toBeVisible();

    await leaveTab();
    serverRevokesSession();
    now += SESSION_REVALIDATE_INTERVAL_MS;
    const answerSessionCheck = holdNextSessionCheck();
    const { firstFrameShows } = comeBack();

    // Nothing in this browser changed, so the screen comes back while the server is asked.
    expect(firstFrameShows).toBe("Ana Ruiz");

    await answerSessionCheck();

    expect(screen.queryByText("Ana Ruiz")).toBeNull();
    expect(screen.getByText("Verificando tu sesión…")).toBeVisible();
  });

  it("asks the server again only once the revalidation interval has passed", async () => {
    await openTab();
    expect(await screen.findByRole("heading", { name: "Ana Ruiz" })).toBeVisible();
    await leaveTab();
    const checks = sessionChecks;

    comeBack();
    await leaveTab();
    comeBack();
    expect(sessionChecks).toBe(checks);

    now += SESSION_REVALIDATE_INTERVAL_MS;
    comeBack();
    await sessionReadsAnswered();
    expect(sessionChecks).toBe(checks + 1);
  });

  it("keeps the screen when the background check can't reach the server", async () => {
    await openTab();
    expect(await screen.findByRole("heading", { name: "Ana Ruiz" })).toBeVisible();

    await leaveTab();
    sessionStatus = 503;
    now += SESSION_REVALIDATE_INTERVAL_MS;
    comeBack();
    await sessionReadsAnswered();

    expect(screen.getByRole("heading", { name: "Ana Ruiz" })).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps asking at most once per interval while the server keeps failing", async () => {
    await openTab();
    expect(await screen.findByRole("heading", { name: "Ana Ruiz" })).toBeVisible();
    await leaveTab();
    sessionStatus = 503;
    now += SESSION_REVALIDATE_INTERVAL_MS;
    comeBack();
    await sessionReadsAnswered();
    const checks = sessionChecks;

    for (let returns = 0; returns < 3; returns++) {
      await leaveTab();
      comeBack();
      await sessionReadsAnswered();
    }

    expect(sessionChecks).toBe(checks);
    expect(screen.getByRole("heading", { name: "Ana Ruiz" })).toBeVisible();
  });

  it("drops the previous user's data when another tab signed out", async () => {
    await openTab();
    expect(await screen.findByRole("heading", { name: "Ana Ruiz" })).toBeVisible();

    await leaveTab();
    await anotherTabSignsIn(null);
    const answerSessionCheck = holdNextSessionCheck();
    comeBack();

    expect(screen.queryByRole("heading", { name: "Ana Ruiz" })).toBeNull();

    await answerSessionCheck();

    expect(screen.queryByText("Ana Ruiz")).toBeNull();
    expect(screen.getByText("Verificando tu sesión…")).toBeVisible();
  });

  it("keeps the data hidden when the session can't be checked, and shows it after a retry", async () => {
    await openTab();
    expect(await screen.findByRole("heading", { name: "Ana Ruiz" })).toBeVisible();

    await leaveTab();
    await anotherTabSignsIn(ANA);
    sessionStatus = 503;
    comeBack();

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo verificar tu acceso");
    expect(screen.queryByRole("heading", { name: "Ana Ruiz" })).toBeNull();

    sessionStatus = 200;
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByRole("heading", { name: "Ana Ruiz" })).toBeVisible();
  });

  it("waits for the server on every return when storage can't be read", async () => {
    await openTab();
    expect(await screen.findByRole("heading", { name: "Ana Ruiz" })).toBeVisible();
    await leaveTab();

    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Storage is blocked", "SecurityError");
    });
    const answerSessionCheck = holdNextSessionCheck();
    const { firstFrameShows } = comeBack();

    expect(firstFrameShows).toBeNull();

    await answerSessionCheck();

    expect(await screen.findByRole("heading", { name: "Ana Ruiz" })).toBeVisible();
    await leaveTab();
    expect(comeBack().firstFrameShows).toBeNull();
    await sessionReadsAnswered();
  });

  it("shows the screen of a tab that opened hidden and came forward before the gate listened", async () => {
    // The first read happens while rendering; the tab is visible by the time effects run,
    // and its visibilitychange fired before anyone listened.
    let reads = 0;
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => (reads++ === 0 ? "hidden" : "visible"),
    });

    await openTab();

    expect(await screen.findByRole("heading", { name: "Ana Ruiz" })).toBeVisible();
    expect(screen.queryByText("Verificando tu sesión…")).toBeNull();
  });

  it("hides the previous user's data in a visible tab as soon as the notice arrives", async () => {
    await openTab();
    expect(await screen.findByRole("heading", { name: "Ana Ruiz" })).toBeVisible();

    const answerSessionCheck = holdNextSessionCheck();
    await anotherTabSignsInAndAnnounces(BRUNO);

    expect(await screen.findByText("Verificando tu sesión…")).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Ana Ruiz" })).toBeNull();

    await answerSessionCheck();

    expect(await screen.findByRole("heading", { name: "Bruno Díaz" })).toBeVisible();
    expect(screen.queryByText("Ana Ruiz")).toBeNull();
  });
});
