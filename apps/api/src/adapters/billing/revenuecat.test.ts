import { describe, it, expect } from "vite-plus/test";
import { revenueCatFromEnv } from "./revenuecat.ts";
import { createFetch } from "@/http/http-app.harness.ts";
import { asActorId } from "@futrob/shared-kernel";

const now = new Date("2026-12-01T00:00:00Z");
const expires_date = "2027-01-01T00:00:00Z";
const config = { REVENUECAT_ENVIRONMENT: "production", REVENUECAT_API_KEY: "sk_fixture" };
const player = asActorId("actor-player");
const reviewer = asActorId("actor-app-review");
describe("verified native subscriptions", () => {
  it.each([
    ["monthly", {}, true],
    ["yearly", { unsubscribe_detected_at: now.toISOString() }, true],
    ["monthly", { is_sandbox: true }, false],
    ["yearly", { refunded_at: now.toISOString() }, false],
    ["monthly", { expires_date: now.toISOString() }, false],
    ["monthly", { expires_date: now.toISOString(), grace_period_expires_date: expires_date }, true],
    ["lifetime", { expires_date: null }, false],
  ] as const)("checks %s with %o", async (product, patch, expected) => {
    const subscription = { is_sandbox: false, expires_date, ...patch };
    const provider = revenueCatFromEnv(
      config,
      createFetch((url) => {
        expect(url).toBe("https://api.revenuecat.com/v1/subscribers/opaque");
        return Response.json({
          subscriber: {
            entitlements: {
              futrob_player_plus: {
                product_identifier: product,
                expires_date: subscription.expires_date,
              },
            },
            subscriptions: { [product]: subscription },
          },
        });
      }),
    );
    expect((await provider?.status("opaque", now, player))?.active).toBe(expected);
  });
  it.each([
    [{}, true],
    [{ unsubscribe_detected_at: now.toISOString() }, false],
    [{ refunded_at: now.toISOString() }, false],
    [{ is_sandbox: true }, false],
    [{ expires_date: now.toISOString() }, false],
    [{ expires_date: now.toISOString(), billing_issues_detected_at: now.toISOString() }, true],
    [{ expires_date: now.toISOString(), auto_resume_date: expires_date }, true],
  ] as const)("detects outstanding renewals even without access %o", async (patch, expected) => {
    const store = revenueCatFromEnv(
      config,
      createFetch(() =>
        Response.json({
          subscriber: {
            entitlements: {},
            subscriptions: { monthly: { is_sandbox: false, expires_date, ...patch } },
          },
        }),
      ),
    );
    expect(await store?.status("opaque", now, player)).toEqual({
      sandbox: false,
      active: false,
      renewalPending: expected,
    });
  });
  it("identifies the store that can resume a paused plan without granting Plus", async () => {
    const store = revenueCatFromEnv(
      config,
      createFetch(() =>
        Response.json({
          subscriber: {
            entitlements: {},
            subscriptions: {
              monthly: {
                is_sandbox: false,
                store: "play_store",
                expires_date: now.toISOString(),
                auto_resume_date: expires_date,
              },
            },
          },
        }),
      ),
    );
    expect(await store?.status("opaque", now, player)).toEqual({
      sandbox: false,
      active: false,
      renewalPending: true,
      renewalStore: "play_store",
    });
  });
  it("rejects an incomplete store response when an unexpired entitlement lacks its subscription record", async () => {
    const store = revenueCatFromEnv(
      config,
      createFetch(() =>
        Response.json({
          subscriber: {
            entitlements: { futrob_player_plus: { product_identifier: "monthly", expires_date } },
            subscriptions: {},
          },
        }),
      ),
    );
    await expect(store?.status("opaque", now, player)).rejects.toMatchObject({
      code: "billing.payment_provider_unavailable",
    });
  });
  it("does not mistake an unavailable provider for permission to start another checkout", async () => {
    const provider = revenueCatFromEnv(
      config,
      createFetch(() => new Response(null, { status: 503 })),
    );
    await expect(provider?.status("opaque", now, player)).rejects.toMatchObject({
      code: "billing.payment_provider_unavailable",
    });
  });
  describe("App Review account on production", () => {
    const review = { ...config, REVENUECAT_APP_REVIEW_ACTOR_ID: reviewer };
    const purchase = { is_sandbox: true, store: "app_store", expires_date };
    const subscriber = (
      env: NodeJS.ProcessEnv,
      subscriptions: object,
      product: string,
      expiry = expires_date,
    ) =>
      revenueCatFromEnv(
        env,
        createFetch(() =>
          Response.json({
            subscriber: {
              entitlements: {
                futrob_player_plus: { product_identifier: product, expires_date: expiry },
              },
              subscriptions,
            },
          }),
        ),
      );
    const lookup = (env: NodeJS.ProcessEnv, patch: object) => {
      const monthly = { ...purchase, ...patch };
      return subscriber(env, { monthly }, "monthly", monthly.expires_date);
    };
    const past = now.toISOString();

    it.each([
      ["a valid purchase", {}, true, true],
      ["a canceled renewal", { unsubscribe_detected_at: past }, true, false],
      ["a refund", { refunded_at: past }, false, false],
      ["an expired purchase", { expires_date: past }, false, false],
      ["a billing retry", { expires_date: past, billing_issues_detected_at: past }, false, true],
      ["Google Play", { store: "play_store" }, false, false],
      ["Test Store", { store: "test_store" }, false, false],
      ["an unidentified store", { store: undefined }, false, false],
    ] as const)("evaluates %s", async (_name, patch, active, renewalPending) => {
      expect(await lookup(review, patch)?.status("opaque", now, reviewer)).toMatchObject({
        sandbox: true,
        active,
        renewalPending,
      });
    });

    const real = { is_sandbox: false, store: "app_store", expires_date };
    const canceled = { ...real, unsubscribe_detected_at: past };
    it.each([
      ["a renewing one", { monthly: real }, "monthly", true],
      ["a canceled one that is still paid", { monthly: canceled }, "monthly", true],
      [
        "one behind a longer sandbox purchase",
        { monthly: canceled, yearly: purchase },
        "yearly",
        true,
      ],
      [
        "one behind a refunded sandbox purchase",
        { monthly: canceled, yearly: { ...purchase, refunded_at: past } },
        "yearly",
        false,
      ],
      [
        "a billing retry",
        { monthly: { ...real, expires_date: past, billing_issues_detected_at: past } },
        "monthly",
        false,
      ],
    ])(
      "gives priority to a real subscription: %s",
      async (_name, subscriptions, product, active) => {
        const store = subscriber(review, subscriptions, product);
        const status = await store?.status("opaque", now, reviewer);
        expect(status).toMatchObject({ sandbox: false, active, renewalStore: "app_store" });
        expect(status?.active || status?.renewalPending).toBe(true);
      },
    );

    it.each([
      ["refunded", { ...real, refunded_at: past }],
      ["expired", { ...canceled, expires_date: past }],
    ])("returns to sandbox once the real subscription is %s", async (_name, monthly) => {
      const store = subscriber(review, { monthly, yearly: purchase }, "yearly");
      expect(await store?.status("opaque", now, reviewer)).toMatchObject({
        sandbox: true,
        active: true,
      });
    });

    it("keeps every other account on real purchases", async () => {
      expect(await lookup(review, {})?.status("opaque", now, player)).toEqual({
        sandbox: false,
        active: false,
        renewalPending: false,
      });
      expect(
        await lookup(review, { is_sandbox: false })?.status("opaque", now, player),
      ).toMatchObject({ sandbox: false, active: true, renewalPending: true });
    });

    it.each([undefined, "", "  "])("stays off when the setting is %o", async (value) => {
      const store = lookup({ ...config, REVENUECAT_APP_REVIEW_ACTOR_ID: value }, {});
      expect(await store?.status("opaque", now, reviewer)).toMatchObject({
        sandbox: false,
        active: false,
      });
    });

    it.each([
      ["several accounts", { REVENUECAT_APP_REVIEW_ACTOR_ID: "actor-a,actor-b" }],
      ["a wildcard", { REVENUECAT_APP_REVIEW_ACTOR_ID: "*" }],
      ["a sandbox deployment", { REVENUECAT_ENVIRONMENT: "sandbox" }],
    ])("refuses to start with %s", (_name, patch) => {
      expect(() => revenueCatFromEnv({ ...review, ...patch }, fetch)).toThrow(
        "Invalid RevenueCat App Review account",
      );
    });
  });
  it("rejects the test store on a production deployment", () => {
    expect(() =>
      revenueCatFromEnv(
        {
          REVENUECAT_API_KEY: "test_fixture",
          REVENUECAT_ENVIRONMENT: "sandbox",
          WEB_BASE_URL: "https://futrob.com/",
        },
        fetch,
      ),
    ).toThrow();
    expect(() =>
      revenueCatFromEnv(
        {
          REVENUECAT_API_KEY: "test_fixture",
          REVENUECAT_ENVIRONMENT: "sandbox",
          NODE_ENV: "production",
        },
        fetch,
      ),
    ).toThrow();
  });
});
