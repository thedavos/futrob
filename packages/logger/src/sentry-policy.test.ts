import { describe, expect, it } from "vite-plus/test";
import {
  applySentryEventPolicy,
  applySentryTransactionPolicy,
  buildSentryInitConfig,
  filterAndScrubSentryEvent,
  isExpectedFailure,
  requestIdFromSentryEvent,
  scrubSentryEvent,
  scrubSentryEnvelope,
  sentrySdkOptions,
  sentryServiceTags,
  sentryV10DataCollection,
  withRequestIdTag,
  type SentryEnvelopeLike,
  type SentryEventLike,
} from "./sentry-policy.ts";

describe("Sentry init gating", () => {
  it("does not enable when the DSN is missing", () => {
    expect(
      buildSentryInitConfig({
        nodeEnv: "production",
        service: "auth",
      }),
    ).toBeUndefined();
  });

  it("does not enable in development even with a DSN", () => {
    expect(
      buildSentryInitConfig({
        dsn: "https://public@o0.ingest.sentry.io/1",
        nodeEnv: "development",
        service: "api",
      }),
    ).toBeUndefined();
  });

  it("enables only in production with a DSN and stamps service plus environment", () => {
    const config = buildSentryInitConfig({
      dsn: " https://public@o0.ingest.sentry.io/1 ",
      nodeEnv: "production",
      environment: "staging",
      service: "web",
    });
    expect(config).toEqual({
      dsn: "https://public@o0.ingest.sentry.io/1",
      environment: "staging",
      service: "web",
      tracesSampleRate: 0.1,
    });
    expect(sentryServiceTags(config!)).toEqual({
      service: "web",
      environment: "staging",
    });
  });

  it.each([
    ["0.25", 0.25],
    ["0", 0],
    [" 1 ", 1],
    ["", 0.1],
    ["1.5", 0.1],
    ["-1", 0.1],
    ["all", 0.1],
  ])("reads the trace sample rate %j as %d", (raw, expected) => {
    expect(
      buildSentryInitConfig({
        dsn: "https://public@o0.ingest.sentry.io/1",
        nodeEnv: "production",
        service: "api",
        tracesSampleRate: raw,
      })?.tracesSampleRate,
    ).toBe(expected);
  });

  it("forwards a trimmed release when provided and omits it when unset or blank", () => {
    const withRelease = sentrySdkOptions({
      dsn: "https://public@o0.ingest.sentry.io/1",
      nodeEnv: "production",
      service: "api",
      release: " 9c1498a8 ",
    });
    expect(withRelease?.release).toBe("9c1498a8");

    const withoutRelease = sentrySdkOptions({
      dsn: "https://public@o0.ingest.sentry.io/1",
      nodeEnv: "production",
      service: "api",
    });
    expect(withoutRelease?.release).toBeUndefined();
    expect(withoutRelease && "release" in withoutRelease).toBe(false);

    const blankRelease = sentrySdkOptions({
      dsn: "https://public@o0.ingest.sentry.io/1",
      nodeEnv: "production",
      service: "api",
      release: "   ",
    });
    expect(blankRelease?.release).toBeUndefined();
    expect(blankRelease && "release" in blankRelease).toBe(false);
  });
});

describe("expected-failure filter", () => {
  it("treats a stable wire code as expected", () => {
    expect(isExpectedFailure({ code: "auth.invalid_credentials" })).toBe(true);
    const event = { extra: { ok: true } };
    expect(
      filterAndScrubSentryEvent(event, { originalException: { code: "api.not_found" } }),
    ).toBeNull();
  });

  it("treats Better Auth refusal codes as expected", () => {
    expect(isExpectedFailure({ code: "EMAIL_NOT_VERIFIED" })).toBe(true);
    expect(isExpectedFailure({ code: "INVALID_EMAIL_OR_PASSWORD" })).toBe(true);
  });

  it.each([
    "42P01",
    "40P01",
    "ECONNREFUSED",
    "EAI_AGAIN",
    "UND_ERR_CONNECT_TIMEOUT",
    "CERT_HAS_EXPIRED",
    "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
    "INVALID_CA",
  ])("reports a driver or network error with code %s", (code) => {
    const originalException = Object.assign(new Error("connection failed"), { code });
    expect(filterAndScrubSentryEvent({ extra: { ok: true } }, { originalException })).toEqual(
      expect.objectContaining({ extra: { ok: true } }),
    );
  });

  it("lets defects without a code through", () => {
    expect(isExpectedFailure(new Error("boom"))).toBe(false);
    expect(isExpectedFailure({ message: "boom" })).toBe(false);
    expect(isExpectedFailure({ code: "" })).toBe(false);
    expect(isExpectedFailure(null)).toBe(false);
  });
});

describe("event scrubbing", () => {
  it("drops request bodies, cookies, credentials, tokens, and emails", () => {
    const event = {
      request: {
        method: "POST",
        url: "https://auth.futrob.com/api/auth/sign-in/email",
        data: { email: "ana@club.mx", password: "secret-pass" },
        cookies: { better_auth: "session-cookie" },
        query_string: "token=reset-secret",
        headers: {
          Authorization: "Bearer session-token",
          Cookie: "better-auth.session=abc",
          "X-Request-ID": "9b020aa7-9c5e-4cca-b8ea-daeb047c6dca",
          "Content-Type": "application/json",
        },
      },
      user: {
        id: "actor-1",
        email: "ana@club.mx",
        username: "ana",
        ip_address: "203.0.113.10",
      },
      extra: {
        password: "secret-pass",
        token: "session-token",
        path: "/api/auth/sign-in/email",
      },
      breadcrumbs: [{ data: { authorization: "Bearer session-token", step: "sign-in" } }],
    };
    const scrubbed = scrubSentryEvent(event);

    expect(scrubbed.request).toEqual({
      method: "POST",
      url: "https://auth.futrob.com/api/auth/sign-in/email",
      headers: {
        Authorization: "[Filtered]",
        Cookie: "[Filtered]",
        "X-Request-ID": "9b020aa7-9c5e-4cca-b8ea-daeb047c6dca",
        "Content-Type": "application/json",
      },
    });
    expect(scrubbed.user).toEqual({ id: "actor-1" });
    expect(scrubbed.extra).toEqual({
      password: "[Filtered]",
      token: "[Filtered]",
      path: "/api/auth/sign-in/email",
    });
    expect(scrubbed.breadcrumbs).toEqual([
      { data: { authorization: "[Filtered]", step: "sign-in" } },
    ]);
    expect(JSON.stringify(scrubbed)).not.toMatch(
      /secret-pass|session-token|ana@club\.mx|session-cookie|reset-secret/,
    );
  });

  it("redacts invitation tokens in the request URL", () => {
    const event = {
      request: {
        method: "GET",
        url: "https://app.futrob.com/invitations/accept/plain-invite-token?token=reset-secret",
      },
    };
    const scrubbed = scrubSentryEvent(event);
    expect(scrubbed.request?.url).toBe(
      "https://app.futrob.com/invitations/accept/[Filtered]?token=[Filtered]",
    );
    expect(JSON.stringify(scrubbed)).not.toMatch(/plain-invite-token|reset-secret/);
  });

  it("redacts invitation tokens in Referer and breadcrumb URLs", () => {
    const page = "https://app.futrob.com/roster-invitations/accept/SYNTHETIC_INVITE_TOKEN";
    const scrubbed = scrubSentryEvent({
      request: {
        url: "https://app.futrob.com/api/auth/get-session",
        headers: { Referer: page },
      },
      breadcrumbs: [
        { category: "fetch", data: { url: page, method: "GET" } },
        { category: "navigation", message: `to ${page}` },
      ],
    });
    expect(scrubbed.request?.headers).toEqual({
      Referer: "https://app.futrob.com/roster-invitations/accept/[Filtered]",
    });
    expect(JSON.stringify(scrubbed)).not.toMatch(/SYNTHETIC_INVITE_TOKEN/);
  });

  it("keeps route and error context without sending recovery or invitation credentials", () => {
    const event = applySentryEventPolicy({
      message:
        "Reset failed for player@example.test at futrob://reset-password?token=private-reset",
      transaction: "/invitations/accept/private-invite",
      request: {
        url: "https://auth.example.test/api/auth/reset-password/private-link?callbackURL=/reset-password",
      },
      contexts: { trace: { data: { "url.full": "futrob://reset-password?token=private-reset" } } },
      breadcrumbs: [{ message: "GET /roster-invitations/accept/private-roster" }],
    });
    expect(event?.message).toContain("Reset failed");
    expect(event?.transaction).toBe("/invitations/accept/[Filtered]");
    expect(JSON.stringify(event)).not.toContain("private-link");
    expect(JSON.stringify(event)).not.toMatch(/private-|player@example/);
  });

  it("redacts invitation tokens in transaction names, spans, and trace context", () => {
    const url = "https://app.futrob.com/roster-invitations/accept/SYNTHETIC_INVITE_TOKEN";
    const scrubbed = applySentryTransactionPolicy({
      transaction: "GET /roster-invitations/accept/SYNTHETIC_INVITE_TOKEN",
      request: { url, headers: { Referer: url } },
      contexts: {
        trace: {
          trace_id: "trace-1",
          data: {
            "url.full": url,
            "url.path": "/roster-invitations/accept/SYNTHETIC_INVITE_TOKEN",
          },
        },
      },
      spans: [
        {
          description: `GET ${url}`,
          data: { "http.url": url, "http.request.header.cookie": "session-cookie" },
        },
      ],
    });
    expect(scrubbed.transaction).toBe("GET /roster-invitations/accept/[Filtered]");
    expect(JSON.stringify(scrubbed)).not.toMatch(/SYNTHETIC_INVITE_TOKEN|session-cookie/);
    expect(JSON.stringify(scrubbed)).toContain("trace-1");
  });

  it("redacts onboarding orgInvitation and invitation query tokens across events, transactions, spans, and envelopes (#565)", () => {
    const orgUrl = "https://app.futrob.com/onboarding/review?orgInvitation=SYNTHETIC_ORG_TOKEN";
    const compUrl =
      "https://app.futrob.com/onboarding/invitation?invitation=SYNTHETIC_COMP_TOKEN#step";

    const scrubbedEvent = scrubSentryEvent({
      request: { url: orgUrl, headers: { Referer: compUrl } },
      breadcrumbs: [
        { category: "navigation", data: { from: orgUrl, to: compUrl } },
        { category: "fetch", message: `GET ${orgUrl}` },
      ],
    });
    expect(scrubbedEvent.request?.url).toBe(
      "https://app.futrob.com/onboarding/review?orgInvitation=[Filtered]",
    );
    expect(scrubbedEvent.request?.headers).toEqual({
      Referer: "https://app.futrob.com/onboarding/invitation?invitation=[Filtered]#step",
    });
    expect(JSON.stringify(scrubbedEvent)).not.toMatch(/SYNTHETIC_ORG_TOKEN|SYNTHETIC_COMP_TOKEN/);

    const scrubbedTx = applySentryTransactionPolicy({
      transaction: `GET /onboarding/review?orgInvitation=SYNTHETIC_ORG_TOKEN`,
      request: { url: orgUrl, headers: { Referer: compUrl } },
      contexts: {
        trace: {
          trace_id: "trace-2",
          data: {
            "url.full": orgUrl,
            "http.referer": compUrl,
            "url.query": "orgInvitation=SYNTHETIC_ORG_TOKEN&other=1",
            "http.request.header.referer": [orgUrl, compUrl],
          },
        },
      },
      spans: [
        {
          description: `GET ${compUrl}`,
          data: {
            "http.url": orgUrl,
            "url.query": "invitation=SYNTHETIC_COMP_TOKEN",
            "http.request.header.referer": [compUrl],
          },
        },
      ],
    });
    expect(scrubbedTx.transaction).toBe("GET /onboarding/review?orgInvitation=[Filtered]");
    expect(scrubbedTx.contexts?.trace?.data).toMatchObject({
      "url.query": "orgInvitation=[Filtered]&other=1",
      "http.request.header.referer": [
        "https://app.futrob.com/onboarding/review?orgInvitation=[Filtered]",
        "https://app.futrob.com/onboarding/invitation?invitation=[Filtered]#step",
      ],
    });
    expect(scrubbedTx.spans?.[0]?.data).toMatchObject({
      "url.query": "invitation=[Filtered]",
      "http.request.header.referer": [
        "https://app.futrob.com/onboarding/invitation?invitation=[Filtered]#step",
      ],
    });
    expect(sentryV10DataCollection.urlQueryParams.deny).toContain("invitation");
    expect(sentryV10DataCollection.httpHeaders.request.deny).toContain("referer");
    expect(JSON.stringify(scrubbedTx)).not.toMatch(/SYNTHETIC_ORG_TOKEN|SYNTHETIC_COMP_TOKEN/);

    const envelope: Parameters<typeof scrubSentryEnvelope>[0] = [
      { trace: { transaction: `GET /onboarding/review?orgInvitation=SYNTHETIC_ORG_TOKEN` } },
    ];
    scrubSentryEnvelope(envelope);
    expect(JSON.stringify(envelope)).toContain("GET /onboarding/review?orgInvitation=[Filtered]");
    expect(JSON.stringify(envelope)).not.toContain("SYNTHETIC_ORG_TOKEN");
  });

  it("drops SQL params and emails from exception messages but keeps the stack", () => {
    const frames = [{ filename: "drizzle-orm/node-postgres/session.js", lineno: 124 }];
    const scrubbed = applySentryEventPolicy({
      exception: {
        values: [
          {
            type: "Error",
            value: "duplicate key: Key (email)=(ana@club.mx) already exists",
          },
          {
            type: "Error",
            value:
              'Failed query: select "id" from "auth_users" where "email" = $1\nparams: ana@club.mx,SYNTHETIC_PARAM',
            stacktrace: { frames },
          },
        ],
      },
    });
    expect(scrubbed?.exception).toEqual({
      values: [
        { type: "Error", value: "duplicate key: Key (email)=([Filtered]) already exists" },
        {
          type: "Error",
          value:
            'Failed query: select "id" from "auth_users" where "email" = $1\nparams: [Filtered]',
          stacktrace: { frames },
        },
      ],
    });
    expect(JSON.stringify(scrubbed)).not.toMatch(/ana@club\.mx|SYNTHETIC_PARAM/);
  });

  it("drops a user object that only has an email", () => {
    expect(scrubSentryEvent({ user: { email: "ana@club.mx" } }).user).toBeUndefined();
  });

  it("builds SDK options only when production delivery is allowed", () => {
    expect(
      sentrySdkOptions({
        dsn: "https://public@o0.ingest.sentry.io/1",
        nodeEnv: "development",
        service: "mobile",
      }),
    ).toBeUndefined();

    const options = sentrySdkOptions({
      dsn: "https://public@o0.ingest.sentry.io/1",
      nodeEnv: "production",
      service: "auth",
    });
    expect(options?.initialScope.tags).toEqual({ service: "auth", environment: "production" });
    expect(options?.dataCollection.userInfo).toBe(false);
    expect(options?.dataCollection.httpBodies).toEqual([]);
    expect(options?.dataCollection.queues).toBe(false);
    expect(options?.traceLifecycle).toBe("static");
    const rejected = { extra: { token: "session-token" } };
    expect(
      applySentryEventPolicy(rejected, { originalException: { code: "auth.invalid_credentials" } }),
    ).toBeNull();
  });

  it("copies a valid request id onto tags", () => {
    const requestId = "9b020aa7-9c5e-4cca-b8ea-daeb047c6dca";
    const event: SentryEventLike = {
      request: { headers: { "X-Request-ID": requestId } },
    };
    expect(requestIdFromSentryEvent(event)).toBe(requestId);
    expect(withRequestIdTag(event, requestId).tags?.request_id).toBe(requestId);
    expect(
      requestIdFromSentryEvent({ request: { headers: { "X-Request-ID": "not-a-uuid" } } }),
    ).toBeUndefined();
  });

  it("scrubs an event and tags the request id in one pass", () => {
    const requestId = "9b020aa7-9c5e-4cca-b8ea-daeb047c6dca";
    const event: SentryEventLike = {
      request: {
        headers: {
          Authorization: "Bearer session-token",
          "X-Request-ID": requestId,
        },
      },
      user: { id: "actor-1", email: "ana@club.mx" },
      extra: { password: "secret-pass" },
      tags: {},
    };
    const next = applySentryEventPolicy(event);
    expect(next?.request).toEqual({
      headers: {
        Authorization: "[Filtered]",
        "X-Request-ID": requestId,
      },
    });
    expect(next?.user).toEqual({ id: "actor-1" });
    expect(next?.tags?.request_id).toBe(requestId);
    expect(JSON.stringify(next)).not.toMatch(/secret-pass|session-token|ana@club\.mx/);
  });
});

describe("Sentry envelope header scrubbing", () => {
  it("replaces invite tokens on trace.transaction", () => {
    const envelope: SentryEnvelopeLike = [
      {
        event_id: "event-1",
        trace: {
          transaction: "GET /roster-invitations/accept/SYNTHETIC_INVITE_TOKEN",
        },
      },
      { type: "transaction" },
    ];
    scrubSentryEnvelope(envelope);
    expect(JSON.stringify(envelope)).not.toContain("SYNTHETIC_INVITE_TOKEN");
    expect(JSON.stringify(envelope)).toContain("/roster-invitations/accept/[Filtered]");
  });
});
