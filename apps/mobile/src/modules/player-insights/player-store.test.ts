import { beforeEach, afterEach, describe, it, expect, vi } from "vite-plus/test";
import { Platform } from "react-native";
import { clearSession, getSessionGeneration, saveSession } from "@/modules/identity/session-store";
import { runPlayerStore, storeKey } from "./player-store";
import { installFakeApi } from "../../../test/fake-api";

const sdk = vi.hoisted(() => ({
  PURCHASES_ERROR_CODE: { PAYMENT_PENDING_ERROR: "20" },
  isConfigured: async () => true,
  overridePreferredLocale: vi.fn(),
  getAppUserID: async () => "customer",
  isAnonymous: async () => false,
  addCustomerInfoUpdateListener: vi.fn(),
  removeCustomerInfoUpdateListener: vi.fn(),
  logOut: vi.fn(async () => undefined),
  getCustomerInfo: vi.fn(),
  getOfferings: vi.fn(),
  purchasePackage: vi.fn(),
  restorePurchases: vi.fn(),
  invalidateCustomerInfoCache: vi.fn(),
}));
const paywall = vi.hoisted(() => vi.fn());
vi.mock("react-native-purchases", () => ({ default: sdk, LOG_LEVEL: { ERROR: "ERROR" } }));
vi.mock("react-native-purchases-ui", () => ({
  default: { presentPaywall: paywall },
  PAYWALL_RESULT: {
    CANCELLED: "CANCELLED",
    ERROR: "ERROR",
    PURCHASED: "PURCHASED",
    RESTORED: "RESTORED",
  },
}));

const monthly = {
  packageType: "MONTHLY",
  product: { identifier: "player_plus_monthly", subscriptionPeriod: "P1M", priceString: "$3" },
};
const yearly = {
  packageType: "ANNUAL",
  product: { identifier: "player_plus_yearly", subscriptionPeriod: "P1Y", priceString: "$30" },
};
const lifetime = {
  packageType: "LIFETIME",
  product: { identifier: "lifetime", subscriptionPeriod: null },
};
const inactive = { entitlements: { active: {} } };
const active = {
  requestDate: "2026-12-29T17:00:00Z",
  entitlements: {
    active: {
      futrob_player_plus: { isActive: true, isSandbox: true, expirationDate: "2030-01-01" },
    },
  },
};
const customer = { appUserId: "customer", active: false, sandbox: true, canPurchase: true };
const refresh = vi.fn();
const platform = Platform.OS;

describe("Player Plus native store", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    paywall.mockReset();
    vi.stubGlobal("__DEV__", true);
    vi.stubEnv("EXPO_PUBLIC_REVENUECAT_TEST_API_KEY", "test_fixture");
    await saveSession({
      token: "session",
      user: { id: "user", name: "Ada", email: "ada@example.test" },
    });
    installFakeApi({
      "/players/me/plan/store": (_url, init) =>
        init?.method === "PUT"
          ? Response.json({ reservationId: "checkout-1" })
          : Response.json(customer),
    });
    sdk.getCustomerInfo.mockResolvedValue(inactive);
    sdk.getOfferings.mockResolvedValue({
      all: {
        player_plus: { metadata: { native_paywall: true }, availablePackages: [monthly, yearly] },
      },
    });
  });
  afterEach(async () => {
    Platform.OS = platform;
    vi.useRealTimers();
    await clearSession();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  it("never configures the test store in a release", () => {
    vi.stubGlobal("__DEV__", false);
    expect(storeKey()).toBeUndefined();
  });
  it.each(["subscribe", "restore"] as const)(
    "activates Plus on iOS distribution after the API verifies an App Review %s",
    async (action) => {
      Platform.OS = "ios";
      vi.stubGlobal("__DEV__", false);
      vi.stubEnv("EXPO_PUBLIC_REVENUECAT_IOS_API_KEY", "appl_fixture");
      let verified = false;
      installFakeApi({
        "/players/me/plan/store": (_url, init) =>
          init?.method === "PUT"
            ? Response.json({ reservationId: "checkout-1" })
            : Response.json({ ...customer, active: verified, canPurchase: !verified }),
      });
      if (action === "subscribe") {
        paywall.mockImplementationOnce(async () => {
          verified = true;
          return "PURCHASED";
        });
      } else {
        sdk.restorePurchases.mockImplementationOnce(async () => {
          verified = true;
          return active;
        });
      }
      expect(await runPlayerStore(action, getSessionGeneration(), refresh)).toBe("active");
    },
  );
  it("never opens the paywall or charges a selected package if web took the checkout first", async () => {
    installFakeApi({
      "/players/me/plan/store": (_url, init) =>
        init?.method === "PUT"
          ? Response.json(
              {
                code: "billing.invalid_subscription",
                messageKey: "errors.billing.invalid_subscription",
              },
              { status: 409 },
            )
          : Response.json(customer),
    });
    const generation = getSessionGeneration();
    expect(await runPlayerStore("subscribe", generation, refresh)).toBe("external");
    expect(
      await runPlayerStore(
        { product: "player_plus_monthly", period: "MONTHLY", price: "$3" },
        generation,
        refresh,
      ),
    ).toBe("external");
    expect(paywall).not.toHaveBeenCalled();
    expect(sdk.purchasePackage).not.toHaveBeenCalled();
  });
  it("recovers a committed reservation after the response is lost, then retires its attempt before paying", async () => {
    const attempts: string[] = [];
    let appUserId = customer.appUserId;
    installFakeApi({
      "/players/me/plan/store": (_url, init) => {
        if (init?.method !== "PUT")
          return Response.json({ ...customer, appUserId, canPurchase: attempts.length === 0 });
        const command = JSON.parse(String(init.body));
        attempts.push(command.attemptId);
        if (attempts.length === 1) throw new TypeError("Disconnected after commit");
        return Response.json({ reservationId: command.attemptId });
      },
    });
    const subscribe = () => runPlayerStore("subscribe", getSessionGeneration(), refresh);
    paywall.mockResolvedValueOnce("PURCHASED");
    expect(await subscribe()).toBe("unavailable");
    appUserId = "another-customer";
    expect(await subscribe()).toBe("external");
    expect(paywall).not.toHaveBeenCalled();
    appUserId = customer.appUserId;
    expect(await subscribe()).toBe("waiting");
    expect(attempts).toEqual([expect.any(String), attempts[0]]);
    expect(await subscribe()).toBe("external");
    expect(paywall).toHaveBeenCalledOnce();
  });
  it("reserves before displaying the paywall and releases only its own cancellation", async () => {
    const events: unknown[] = [];
    installFakeApi({
      "/players/me/plan/store": (_url, init) => {
        if (init?.method !== "PUT") return Response.json(customer);
        const command = JSON.parse(String(init.body));
        events.push(command);
        return Response.json({ reservationId: command.action === "release" ? null : "checkout-1" });
      },
    });
    paywall.mockImplementationOnce(async () => {
      events.push("paywall");
      return "CANCELLED";
    });
    expect(await runPlayerStore("subscribe", getSessionGeneration(), refresh)).toBe("cancelled");
    expect(events).toEqual([
      { action: "reserve", attemptId: expect.any(String) },
      "paywall",
      { action: "release", reservationId: "checkout-1" },
    ]);
  });
  it("stops the native payment if the lease expired while the paywall was suspended", async () => {
    installFakeApi({
      "/players/me/plan/store": (_url, init) => {
        if (init?.method !== "PUT") return Response.json(customer);
        return JSON.parse(String(init.body)).action === "reserve"
          ? Response.json({ reservationId: "old" })
          : Response.json(
              {
                code: "billing.invalid_subscription",
                messageKey: "errors.billing.invalid_subscription",
              },
              { status: 409 },
            );
      },
    });
    const resume = vi.fn();
    paywall.mockImplementationOnce(async ({ callbacks }) => {
      const allowed = await new Promise<boolean>((resolve) =>
        callbacks.onPurchasePackageInitiated({ resume: resolve }),
      );
      resume(allowed);
      return allowed ? "PURCHASED" : "CANCELLED";
    });
    await runPlayerStore("subscribe", getSessionGeneration(), refresh);
    expect(resume).toHaveBeenCalledWith(false);
  });
  it("keeps a pending payment reserved and refuses another tap even if the paywall closes", async () => {
    const actions: string[] = [];
    installFakeApi({
      "/players/me/plan/store": (_url, init) => {
        if (init?.method !== "PUT") return Response.json(customer);
        actions.push(JSON.parse(String(init.body)).action);
        return Response.json({ reservationId: "checkout-1" });
      },
    });
    const attempts: boolean[] = [];
    paywall.mockImplementationOnce(async ({ callbacks }) => {
      const attempt = () =>
        new Promise<boolean>((resume) => callbacks.onPurchasePackageInitiated({ resume }));
      attempts.push(await attempt());
      callbacks.onPurchaseError({
        error: { code: sdk.PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR },
      });
      attempts.push(await attempt());
      return "CANCELLED";
    });
    expect(await runPlayerStore("subscribe", getSessionGeneration(), refresh)).toBe("waiting");
    expect(attempts).toEqual([true, false]);
    expect(actions).toEqual(["reserve", "renew"]);
  });
  it("opens a subscription-only paywall and leaves Free intact on cancellation", async () => {
    paywall.mockResolvedValue("CANCELLED");
    expect(await runPlayerStore("subscribe", getSessionGeneration(), refresh)).toBe("cancelled");
    expect(paywall).toHaveBeenCalledOnce();
    expect(sdk.purchasePackage).not.toHaveBeenCalled();
  });
  it("shows local prices without opening an unconfigured paywall, then verifies the purchase", async () => {
    sdk.getOfferings.mockResolvedValue({
      all: { player_plus: { metadata: {}, availablePackages: [yearly, monthly] } },
    });
    const generation = getSessionGeneration();
    const choices = await runPlayerStore("subscribe", generation, refresh);
    expect(choices).toEqual([
      { product: "player_plus_monthly", period: "MONTHLY", price: "$3" },
      { product: "player_plus_yearly", period: "ANNUAL", price: "$30" },
    ]);
    expect(paywall).not.toHaveBeenCalled();
    sdk.purchasePackage.mockImplementationOnce(async () => {
      sdk.getCustomerInfo.mockResolvedValue(active);
      installFakeApi({
        "/players/me/plan/store": () =>
          Response.json({ ...customer, active: true, canPurchase: false }),
      });
      return { customerInfo: active };
    });
    expect(
      await runPlayerStore(
        { product: "player_plus_yearly", period: "ANNUAL", price: "$30" },
        generation,
        refresh,
      ),
    ).toBe("active");
    expect(sdk.purchasePackage).toHaveBeenCalledWith(yearly);
  });
  it("never sells the previous default catalog when player_plus is missing", async () => {
    sdk.getOfferings.mockResolvedValue({
      all: {},
      current: {
        identifier: "default",
        availablePackages: [
          {
            ...monthly,
            product: { ...monthly.product, identifier: "monthly", priceString: "$9.99" },
          },
          lifetime,
        ],
      },
    });
    expect(await runPlayerStore("subscribe", getSessionGeneration(), refresh)).toBe("unavailable");
    expect(paywall).not.toHaveBeenCalled();
  });
  it("excludes lifetime and refuses to charge after a price change", async () => {
    sdk.getOfferings.mockResolvedValue({
      all: {
        player_plus: {
          metadata: { native_paywall: true },
          availablePackages: [monthly, yearly, lifetime],
        },
      },
    });
    const generation = getSessionGeneration();
    const choices = await runPlayerStore("subscribe", generation, refresh);
    expect(choices).toEqual([
      { product: "player_plus_monthly", period: "MONTHLY", price: "$3" },
      { product: "player_plus_yearly", period: "ANNUAL", price: "$30" },
    ]);
    expect(paywall).not.toHaveBeenCalled();
    expect(
      await runPlayerStore(
        { product: "player_plus_monthly", period: "MONTHLY", price: "$1" },
        generation,
        refresh,
      ),
    ).toBe("unavailable");
    expect(sdk.purchasePackage).not.toHaveBeenCalled();
  });
  it.each(["empty", "unavailable"])(
    "releases the checkout after an %s direct restore",
    async (outcome) => {
      const events: string[] = [];
      installFakeApi({
        "/players/me/plan/store": (_url, init) => {
          if (init?.method !== "PUT") return Response.json(customer);
          const { action } = JSON.parse(String(init.body));
          events.push(action);
          return Response.json({ reservationId: action === "release" ? null : "restore-1" });
        },
      });
      sdk.restorePurchases.mockImplementationOnce(async () => {
        events.push("restore");
        if (outcome === "unavailable") throw new Error("Store offline");
        return inactive;
      });
      expect(await runPlayerStore("restore", getSessionGeneration(), refresh)).toBe(outcome);
      expect(events).toEqual(["reserve", "restore", "release"]);
    },
  );
  it("does not unlock insights on a device-only entitlement after restore", async () => {
    sdk.restorePurchases.mockResolvedValue(active);
    sdk.getCustomerInfo.mockResolvedValue(active);
    expect(await runPlayerStore("restore", getSessionGeneration(), refresh)).toBe("waiting");
  });
  it("reports an expired subscription on the first restore when the refreshed store and server agree", async () => {
    sdk.restorePurchases.mockResolvedValueOnce(active);
    sdk.getCustomerInfo.mockResolvedValue(inactive);
    expect(await runPlayerStore("restore", getSessionGeneration(), refresh)).toBe("empty");
  });
  it("allows renewal when the SDK still marks an expired period active and the server confirms Free", async () => {
    sdk.restorePurchases.mockResolvedValueOnce(active);
    sdk.getCustomerInfo.mockResolvedValue({ ...active, requestDate: "2030-01-01T00:00:00Z" });
    const generation = getSessionGeneration();
    expect(await runPlayerStore("restore", generation, refresh)).toBe("empty");
    paywall.mockResolvedValue("CANCELLED");
    expect(await runPlayerStore("subscribe", generation, refresh)).toBe("cancelled");
  });
  it.each(["2026-12-29T17:00:00Z", "2031-01-01T00:00:00Z"])(
    "prevents repurchase during verification with the device clock at %s",
    async (deviceTime) => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(deviceTime));
      sdk.getCustomerInfo.mockResolvedValue(active);
      expect(await runPlayerStore("subscribe", getSessionGeneration(), refresh)).toBe("waiting");
      expect(paywall).not.toHaveBeenCalled();
    },
  );
  it("allows another checkout after an empty restore confirmed Free when the device refresh fails", async () => {
    sdk.restorePurchases.mockResolvedValueOnce(inactive);
    sdk.getCustomerInfo.mockRejectedValueOnce(new Error("Store offline"));
    const generation = getSessionGeneration();
    expect(await runPlayerStore("restore", generation, refresh)).toBe("empty");
    paywall.mockResolvedValueOnce("CANCELLED");
    expect(await runPlayerStore("subscribe", generation, refresh)).toBe("cancelled");
  });
  it("keeps a restored entitlement pending if verification and device refresh cannot confirm access", async () => {
    sdk.restorePurchases.mockResolvedValueOnce(active);
    sdk.getCustomerInfo.mockRejectedValueOnce(new Error("Store offline"));
    expect(await runPlayerStore("restore", getSessionGeneration(), refresh)).toBe("waiting");
  });
  it("recognizes a server-confirmed restore even when the device cannot refresh its receipt", async () => {
    sdk.restorePurchases.mockImplementationOnce(async () => {
      installFakeApi({
        "/players/me/plan/store": () =>
          Response.json({ ...customer, active: true, canPurchase: false }),
      });
      return active;
    });
    sdk.getCustomerInfo.mockRejectedValue(new Error("Store offline"));
    expect(await runPlayerStore("restore", getSessionGeneration(), refresh)).toBe("active");
  });
  it("does not treat an expired restore from the paywall as a new payment", async () => {
    paywall.mockResolvedValue("RESTORED");
    expect(await runPlayerStore("subscribe", getSessionGeneration(), refresh)).toBe("empty");
  });
  it("keeps a completed payment pending even when the store and server have not updated yet", async () => {
    paywall.mockResolvedValue("PURCHASED");
    expect(await runPlayerStore("subscribe", getSessionGeneration(), refresh)).toBe("waiting");
  });
  it("allows a new subscription when only the device cache still shows Plus", async () => {
    let cached: typeof active | typeof inactive = active;
    sdk.getCustomerInfo.mockImplementation(async () => cached);
    sdk.invalidateCustomerInfoCache.mockImplementationOnce(async () => {
      cached = inactive;
    });
    paywall.mockResolvedValue("CANCELLED");
    expect(await runPlayerStore("subscribe", getSessionGeneration(), refresh)).toBe("cancelled");
    expect(paywall).toHaveBeenCalledOnce();
  });
  it("abandons a purchase when the account changes while loading packages", async () => {
    sdk.getOfferings.mockImplementationOnce(async () => {
      await clearSession();
      return { all: { player_plus: { availablePackages: [monthly] } } };
    });
    expect(await runPlayerStore("subscribe", getSessionGeneration(), refresh)).toBe("cancelled");
    expect(paywall).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });
  it("refuses an unrelated current offering", async () => {
    sdk.getOfferings.mockResolvedValue({
      all: {},
      current: { identifier: "team", availablePackages: [monthly] },
    });
    expect(await runPlayerStore("subscribe", getSessionGeneration(), refresh)).toBe("unavailable");
    expect(paywall).not.toHaveBeenCalled();
  });
  it("prevents a second purchase if the server goes offline after payment", async () => {
    paywall.mockImplementationOnce(async () => {
      installFakeApi({ "/players/me/plan/store": () => new Response(null, { status: 503 }) });
      return "PURCHASED";
    });
    expect(await runPlayerStore("subscribe", getSessionGeneration(), refresh)).toBe("waiting");
  });
  it("shows a pending payment without another charge", async () => {
    sdk.purchasePackage.mockRejectedValueOnce({ code: "20" });
    expect(
      await runPlayerStore(
        { product: "player_plus_monthly", period: "MONTHLY", price: "$3" },
        getSessionGeneration(),
        refresh,
      ),
    ).toBe("waiting");
  });
});
