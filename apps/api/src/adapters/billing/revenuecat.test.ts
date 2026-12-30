import { describe, it, expect } from "vite-plus/test";
import { revenueCatFromEnv } from "./revenuecat.ts";
import { createFetch } from "@/http/http-app.harness.ts";

const now = new Date("2026-12-01T00:00:00Z");
const expires_date = "2027-01-01T00:00:00Z";
const config = { REVENUECAT_ENVIRONMENT: "production", REVENUECAT_API_KEY: "sk_fixture" };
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
    expect((await provider?.status("opaque", now))?.active).toBe(expected);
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
    expect(await store?.status("opaque", now)).toEqual({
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
    expect(await store?.status("opaque", now)).toEqual({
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
    await expect(store?.status("opaque", now)).rejects.toMatchObject({
      code: "billing.payment_provider_unavailable",
    });
  });
  it("does not mistake an unavailable provider for permission to start another checkout", async () => {
    const provider = revenueCatFromEnv(
      config,
      createFetch(() => new Response(null, { status: 503 })),
    );
    await expect(provider?.status("opaque", now)).rejects.toMatchObject({
      code: "billing.payment_provider_unavailable",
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
